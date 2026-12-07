<?php

namespace QUI\ERP\Accounting\Invoice;

if (!class_exists(InvoiceTemporary::class)) {
    class InvoiceTemporary extends Invoice
    {
        public function getInvoiceType(): int
        {
            return \QUI\ERP\Constants::TYPE_INVOICE_TEMPORARY;
        }
    }
}
