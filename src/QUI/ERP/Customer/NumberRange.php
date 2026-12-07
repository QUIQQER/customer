<?php

namespace QUI\ERP\Customer;

use QUI;
use QUI\ERP\Api\NumberRangeInterface;
use QUI\Users\User;
use QUI\Utils\Doctrine;

use function fclose;
use function flock;
use function fopen;
use function is_numeric;
use function max;
use function preg_match_all;

/**
 * Class NumberRange
 *
 * Number range for customer no.
 */
class NumberRange implements NumberRangeInterface
{
    /**
     * @throws QUI\Exception
     */
    protected function getConfig(): QUI\Config
    {
        $Config = QUI::getPackage('quiqqer/customer')->getConfig();

        if (!$Config instanceof QUI\Config) {
            throw new QUI\Exception('Customer package config is not available.');
        }

        return $Config;
    }

    /**
     * @param null|QUI\Locale $Locale
     *
     * @return string
     */
    public function getTitle($Locale = null): string
    {
        if ($Locale === null) {
            $Locale = QUI::getLocale();
        }

        return $Locale->get('quiqqer/customer', 'NumberRange.title');
    }

    /**
     * Return the current start range value
     *
     * If the next customer no. is set via config / backend settings, then it should be used
     * automatically for the next customer that is created.
     *
     * Otherwise, it is determined by fetching the highest current customerId from database.
     *
     * @return int
     */
    public function getRange(): int
    {
        // Get from config
        try {
            $nextCustomerNoFromConfig = QUI::getPackage('quiqqer/customer')
                ->getConfig()
                ?->get('customer', 'nextCustomerNo');

            if (is_numeric($nextCustomerNoFromConfig)) {
                return (int)$nextCustomerNoFromConfig;
            }
        } catch (\Exception $Exception) {
            QUI\System\Log::writeException($Exception);
        }

        // Determine from current customer numbers in user table
        try {
            $QueryBuilder = QUI::getQueryBuilder();
            $result = $QueryBuilder
                ->select(QUI\Utils\Doctrine::quoteIdentifier('customerId'))
                ->from(QUI\Utils\Doctrine::quoteIdentifier(QUI::getUsers()::table()))
                ->where($QueryBuilder->expr()->isNotNull(QUI\Utils\Doctrine::quoteIdentifier('customerId')))
                ->executeQuery()
                ->fetchFirstColumn();
        } catch (\Exception $Exception) {
            QUI\System\Log::writeException($Exception);
            return 1;
        }

        if (empty($result)) {
            return 1;
        }

        return self::determineNextRange($result);
    }

    /**
     * @param list<mixed> $customerIds
     */
    protected static function determineNextRange(array $customerIds): int
    {
        $highestCustomerNo = 0;

        foreach ($customerIds as $customerId) {
            preg_match_all('#([^\d]*)([0-9]+)$#', (string)$customerId, $matches);

            if (!empty($matches[2][0])) {
                $highestCustomerNo = max($highestCustomerNo, (int)$matches[2][0]);
            }
        }

        return $highestCustomerNo + 1;
    }

    /**
     * @param int $range
     * @return void
     */
    public function setRange(int $range): void
    {
        try {
            $Conf = $this->getConfig();
            $Conf->set('customer', 'nextCustomerNo', $range);
            $Conf->save();
        } catch (\Exception $Exception) {
            QUI\System\Log::writeException($Exception);
        }
    }

    /**
     * Get the next customer no.
     *
     * @return int|string
     */
    public function getNextCustomerNo(): int|string
    {
        return $this->getRange();
    }

    /**
     * Assign and persist one number per customer, even when order and invoice events overlap.
     */
    public function assignIfMissing(User $User): string
    {
        $Lock = fopen(VAR_DIR . 'customer-number-range.lock', 'c');

        if ($Lock === false) {
            throw new QUI\Exception('Could not open the customer number range lock.');
        }

        try {
            if (!flock($Lock, LOCK_EX)) {
                throw new QUI\Exception('Could not lock the customer number range.');
            }

            return $this->assignLocked($User);
        } finally {
            fclose($Lock);
        }
    }

    private function assignLocked(User $User): string
    {
        $Connection = QUI::getDataBaseConnection();
        $Table = Doctrine::quoteIdentifier(QUI::getUsers()::table());
        $customerId = Doctrine::quoteIdentifier('customerId');
        $selectNumber = 'SELECT ' . $customerId . ' FROM ' . $Table . ' WHERE uuid = ?';
        $uuid = $User->getUUID();
        $storedNumber = $Connection->fetchOne($selectNumber, [$uuid]);

        if (!empty($storedNumber)) {
            $User->setAttribute('customerId', $storedNumber);
            return (string)$storedNumber;
        }

        $Config = $this->getConfig();
        $Config->reload();
        $nextNumber = max(1, $this->getRange());

        // A previous save may have persisted the number without advancing the configured range.
        $findNumber = 'SELECT 1 FROM ' . $Table . ' WHERE ' . $customerId . ' = ?';

        while ($Connection->fetchOne($findNumber, [(string)$nextNumber]) !== false) {
            $nextNumber++;
        }

        $User->refresh();
        $User->setAttribute('customerId', (string)$nextNumber);

        try {
            $User->save(QUI::getUsers()->getSystemUser());

            if ((string)$Connection->fetchOne($selectNumber, [$uuid]) !== (string)$nextNumber) {
                throw new QUI\Exception('Could not save the customer number.');
            }
        } catch (\Exception $Exception) {
            $User->refresh();
            throw $Exception;
        }

        if ($this->getRange() <= $nextNumber) {
            $this->setRange($nextNumber + 1);
        }

        return (string)$nextNumber;
    }

    /**
     * Get customer no. prefix
     *
     * @return string
     */
    public function getCustomerNoPrefix(): string
    {
        try {
            $prefix = QUI::getPackage('quiqqer/customer')
                ->getConfig()
                ?->get('customer', 'customerNoPrefix');

            if (is_string($prefix) && $prefix !== '') {
                return $prefix;
            }
        } catch (\Exception $Exception) {
            QUI\System\Log::writeException($Exception);
        }

        return '';
    }
}
