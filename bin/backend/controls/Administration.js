/**
 * @module package/quiqqer/customer/bin/backend/controls/Administration
 * @author www.pcsg.de (Henning Leutz)
 *
 * This is the main administration control for the customer package
 *
 * Customer Administration
 * - List of customers
 * - Manage customer
 * - Search customer
 *
 * @event customerOpenBegin [self, userId]
 * @event onCustomerOpen [self, userId, Panel]
 * @event onCustomerOpenEnd [self, userId, Panel]
 * @event onListOpen [self]
 */
define('package/quiqqer/customer/bin/backend/controls/Administration', [

    'qui/QUI',
    'qui/controls/Control',
    'qui/controls/buttons/Switch',
    'qui/controls/contextmenu/Menu',
    'qui/controls/contextmenu/Item',
    'qui/controls/windows/Prompt',
    'qui/controls/windows/Confirm',

    'package/quiqqer/customer/bin/backend/Handler',
    'controls/grid/Grid',
    'Mustache',
    'Locale',
    'Ajax',
    'Users',
    'Permissions',

    'text!package/quiqqer/customer/bin/backend/controls/Administration.html',
    'css!package/quiqqer/customer/bin/backend/controls/Administration.css'

], function(QUI, QUIControl, QUISwitch, ContextMenu, ContextMenuItem, QUIPrompt, QUIConfirm,
    CustomerHandler, Grid, Mustache, QUILocale, QUIAjax, Users, Permissions, template
) {
    'use strict';

    const lg = 'quiqqer/customer';

    return new Class({

        Extends: QUIControl,
        Type: 'package/quiqqer/customer/bin/backend/controls/Administration',

        Binds: [
            '$onInject',
            '$onDestroy',
            '$onUserRefresh',
            '$onUserChange',
            '$editComplete',
            '$gridDblClick',
            '$gridDblClickBegin',
            '$gridClick',
            'refresh',
            '$closeFilterOnOutsideClick',
            'openDeleteWindow',
            'openAddWindow'
        ],

        options: {
            page: 1,
            perPage: 50,
            editable: true,
            submittable: false,
            add: true,
            customerId: false,

            showEditableButton: false
        },

        initialize: function(options) {
            this.parent(options);

            this.$SearchContainer = null;
            this.$SearchInput = null;
            this.$Toolbar = null;
            this.$Filters = null;
            this.$searchRequestId = 0;
            this.$FilterButton = null;
            this.$customerGroup = null;

            this.$CustomerPanel = null;
            this.$GridContainer = null;
            this.$Grid = null;

            this.addEvents({
                onInject: this.$onInject,
                onDestroy: this.$onDestroy
            });

            Users.addEvents({
                onSwitchStatus: this.$onUserChange,
                onDelete: this.$onUserChange,
                onRefresh: this.$onUserRefresh,
                onSave: this.$onUserRefresh
            });
        },

        /**
         * Create the DOMNode element
         */
        create: function() {
            const self = this;

            this.$Elm = document.createElement('div');
            this.$Elm.className = 'quiqqer-customer-administration';
            this.$Elm.innerHTML = Mustache.render(template, {
                searchPlaceholder: QUILocale.get(lg, 'panel.search.placeholder'),
                search: QUILocale.get('quiqqer/core', 'search'),
                filter: QUILocale.get('quiqqer/core', 'user.panel.search.filter.title').replace(/:\s*$/, ''),
                filterId: this.getId() + '-customer-filters',
                onlyCustomer: QUILocale.get(lg, 'panel.search.switch.customer.group'),
                showEditableButton: this.getAttribute('showEditableButton'),
                editTitle: QUILocale.get(lg, 'panel.search.editable.button.title'),
                editLabel: QUILocale.get(lg, 'panel.search.editable.label'),
                editable: this.getAttribute('editable'),
                title: QUILocale.get(lg, 'panel.search.title'),
                userId: QUILocale.get('quiqqer/core', 'user_id'),
                username: QUILocale.get('quiqqer/core', 'username'),
                firstname: QUILocale.get('quiqqer/core', 'firstname'),
                lastname: QUILocale.get('quiqqer/core', 'lastname'),
                email: QUILocale.get('quiqqer/core', 'email'),
                group: QUILocale.get('quiqqer/core', 'group'),
                c_date: QUILocale.get('quiqqer/core', 'c_date'),
                from: QUILocale.get('quiqqer/core', 'from'),
                to: QUILocale.get('quiqqer/core', 'to')
            });

            this.$SearchContainer = this.$Elm.querySelector('[data-name="toolbar"]');
            const SearchForm = this.$SearchContainer.querySelector('[data-name="search-form"]');
            this.$SearchInput = SearchForm.querySelector('[data-name="search"]');
            this.$FilterButton = this.$SearchContainer.querySelector('[data-name="filter"]');
            this.$Results = this.$Elm.querySelector('[data-name="results"]');
            this.$Filters = this.$Results.querySelector('[data-name="filters"]');
            this.$GridContainer = this.$Results.querySelector('[data-name="grid"]');

            const submitSearch = (event) => {
                event.preventDefault();
                event.stopPropagation();
                this.search();
            };

            SearchForm.addEventListener('submit', submitSearch);
            this.$Filters.addEventListener('submit', submitSearch);
            this.$Filters.addEventListener('change', () => this.search());
            this.$SearchInput.addEventListener('input', () => {
                if (this.$SearchInput.value === '') {
                    this.search();
                }
            });
            this.$FilterButton.addEventListener('click', () => this.toggleFilter());

            const closeOnEscape = (event) => {
                if (event.key === 'Escape' && !this.$Filters.hidden) {
                    event.preventDefault();
                    event.stopPropagation();
                    this.closeFilter();
                    this.$FilterButton.focus();
                }
            };

            this.$SearchContainer.addEventListener('keydown', closeOnEscape);
            this.$Filters.addEventListener('keydown', closeOnEscape);

            const EditMode = this.$SearchContainer.querySelector('[data-name="edit"]');

            if (EditMode) {
                EditMode.addEventListener('change', () => {
                    this.setAttribute('editable', EditMode.checked);
                });
            }

            const Container = document.createElement('div');
            this.$GridContainer.appendChild(Container);

            let columnModel = [];

            if (this.getAttribute('submittable')) {
                columnModel.push({
                    header: '&nbsp',
                    dataIndex: 'submit_button',
                    dataType: 'node',
                    width: 60
                });
            }

            columnModel.push({
                header: QUILocale.get(lg, 'customerId'),
                dataIndex: 'customerId',
                dataType: 'integer',
                width: 100
            });

            /*{
                header   : QUILocale.get('quiqqer/core', 'username'),
                dataIndex: 'username',
                dataType : 'integer',
                width    : 150,
                editable : editable,
                className: editable ? 'clickable' : ''
            }*/

            columnModel.push({
                header: QUILocale.get('quiqqer/core', 'company'),
                dataIndex: 'company',
                dataType: 'string',
                width: 150,
                editable: true,
                className: 'clickable'
            });

            columnModel.push({
                header: QUILocale.get('quiqqer/core', 'firstname'),
                dataIndex: 'firstname',
                dataType: 'string',
                width: 150,
                editable: true,
                className: 'clickable'
            });

            columnModel.push({
                header: QUILocale.get('quiqqer/core', 'lastname'),
                dataIndex: 'lastname',
                dataType: 'string',
                width: 150,
                editable: true,
                className: 'clickable'
            });

            columnModel.push({
                header: QUILocale.get('quiqqer/core', 'email'),
                dataIndex: 'email',
                dataType: 'string',
                width: 150,
                editable: true,
                className: 'clickable'
            });

            columnModel.push({
                header: QUILocale.get('quiqqer/core', 'group'),
                dataIndex: 'usergroup_display',
                dataType: 'string',
                editable: true,
                className: 'clickable'
            });

            columnModel.push({
                dataIndex: 'usergroup',
                dataType: 'string',
                hidden: true
            });

            columnModel.push({
                header: QUILocale.get('quiqqer/core', 'c_date'),
                dataIndex: 'regdate',
                dataType: 'date',
                width: 150
            });

            this.$Grid = new Grid(Container, {
                buttons: [
                    {
                        name: 'add',
                        textimage: 'fa fa-plus',
                        text: QUILocale.get(lg, 'customer.window.create.title'),
                        events: {
                            onClick: self.openAddWindow
                        }
                    },
                    {
                        name: 'delete',
                        position: 'right',
                        'class': 'quiqqer-customer-administration-delete',
                        textimage: 'fa fa-trash',
                        text: QUILocale.get(lg, 'customer.window.delete.title'),
                        disabled: true,
                        events: {
                            onCreate: function(Button) {
                                const ButtonElm = Button.getElm();
                                ButtonElm.setAttribute('aria-label', Button.getAttribute('text'));
                                ButtonElm.firstElementChild?.setAttribute('aria-hidden', 'true');
                                ButtonElm.style.removeProperty('outline');
                            },
                            onClick: self.openDeleteWindow
                        }
                    }
                ].filter((button) => button.name !== 'add' || this.getAttribute('add')),

                columnModel: columnModel,
                pagination: true,
                filterInput: true,
                perPage: this.getAttribute('perPage'),
                page: this.getAttribute('page'),
                sortOn: this.getAttribute('field'),
                serverSort: true,
                showHeader: true,
                sortHeader: true,
                alternaterows: true,
                resizeColumns: true,
                selectable: true,
                multipleSelection: true,
                resizeHeaderOnly: true,
                editable: true,
                editondblclick: true
            });

            // Events
            this.$Grid.addEvents({
                onClick: this.$gridClick,
                onDblClick: this.$gridDblClick,
                onDblClickBegin: this.$gridDblClickBegin,
                // onBlur    : this.$gridBlur,
                editComplete: this.$editComplete,
                refresh: this.refresh
            });

            Container.addEventListener('keyup', () => {
                if (!this.$getCustomerIdForDeletion()) {
                    this.$Grid.getButton('delete').disable();
                }
            });

            return this.$Elm;
        },

        getSearchToolbar: function() {
            if (!this.$Toolbar) {
                this.$Toolbar = new QUIControl({name: 'customer-search'});
                this.$Toolbar.imports(this.$SearchContainer);
            }

            return this.$Toolbar;
        },

        /**
         * event: on inject
         */
        $onInject: function() {
            const self = this;
            const customerId = this.getAttribute('customerId');

            this.$Grid.disable();

            CustomerHandler.getCustomerGroupId().then((customerGroup) => {
                self.$customerGroup = customerGroup;

                if (customerId && customerId !== '0') {
                    return this.$openCustomer(this.getAttribute('customerId'));
                }

                this.$SearchContainer.hidden = false;
                this.$Results.hidden = false;

                if (this.isInWindow()) {
                    this.$SearchInput.focus();
                }

                this.resize();
                return this.refresh().then(() => this.$enableGrid());
            }, () => {
                this.fireEvent('refreshEnd', [this]);
            });
        },

        /**
         * Is the administration in a qui window?
         *
         * @return {boolean}
         */
        isInWindow: function() {
            return !!this.getElm().getParent('.qui-window-popup');
        },

        /**
         * event: on user change
         */
        $onUserRefresh: function() {
            this.refresh();
        },

        /**
         * event: on user status change
         *
         * @param Users
         * @param ids
         */
        $onUserChange: function(Users, ids) {
            let i, len;
            let data = this.$Grid.getData();

            if (typeOf(ids) === 'array') {
                let tmp = {};

                for (i = 0, len = ids.length; i < len; i++) {
                    tmp[ids[i]] = true;
                }

                ids = tmp;
            }

            for (i = 0, len = data.length; i < len; i++) {
                if (typeof ids[data[i].id] === 'undefined') {
                    continue;
                }

                // use is in list, refresh
                this.refresh();
                break;
            }
        },

        /**
         * event: on control destroy
         */
        $onDestroy: function() {
            this.$searchRequestId++;
            this.closeFilter();
            this.$Toolbar?.destroy();

            Users.removeEvents({
                onSwitchStatus: this.$onUserChange,
                onDelete: this.$onUserChange,
                onRefresh: this.$onUserRefresh,
                onSave: this.$onUserRefresh
            });
        },

        /**
         * return all selected customer ids
         *
         * @return {Array}
         */
        getSelectedCustomerIds: function() {
            if (this.$CustomerPanel) {
                return [this.$CustomerPanel.getAttribute('userId')];
            }

            return this.$Grid.getSelectedData().map(function(entry) {
                return entry.user_uuid;
            });
        },

        /**
         * return all selected customer
         *
         * @return {Array}
         */
        getSelectedCustomer: function() {
            return this.$Grid.getSelectedData();
        },

        /**
         * Resize the grid
         *
         * @return {Promise|Promise|Promise|Promise|*}
         */
        resize: function() {
            if (!this.$Grid || this.$Results.hidden) {
                return Promise.resolve();
            }

            return Promise.all([
                this.$Grid.setHeight(this.$GridContainer.clientHeight),
                this.$Grid.setWidth(this.$GridContainer.clientWidth)
            ]).then(() => this.$Grid.resize());
        },

        search: function() {
            this.$Grid.options.page = 1;
            return this.refresh();
        },

        /**
         * Refresh the grid
         */
        refresh: function() {
            const self = this;
            const options = this.$Grid.options;
            const filters = this.$Filters.elements;
            const onlyCustomer = filters['only-customer'].checked;
            const requestId = ++this.$searchRequestId;

            const params = {
                perPage: options.perPage || 50,
                page: options.page || 1,
                sortBy: options.sortBy,
                sortOn: options.sortOn,
                customerGroup: onlyCustomer,
                search: this.$SearchInput.value.trim(),
                onlyCustomer: onlyCustomer ? 1 : 0,
                filter: {
                    userId: filters.userId.checked ? 1 : 0,
                    username: filters.username.checked ? 1 : 0,
                    firstname: filters.firstname.checked ? 1 : 0,
                    lastname: filters.lastname.checked ? 1 : 0,
                    email: filters.email.checked ? 1 : 0,
                    group: filters.group.checked ? 1 : 0,
                    regdate_from: filters['registration-from'].value,
                    regdate_to: filters['registration-to'].value
                }
            };

            this.fireEvent('refreshBegin', [this]);

            return new Promise(function(resolve) {
                const finish = () => {
                    if (requestId === self.$searchRequestId) {
                        self.fireEvent('refreshEnd', [self]);
                    }

                    resolve();
                };

                QUIAjax.get('package_quiqqer_customer_ajax_backend_search', function(result) {
                    if (requestId !== self.$searchRequestId) {
                        resolve();
                        return;
                    }

                    const onChange = function(Switch) {
                        const userStatus = Switch.getStatus();
                        const userId = Switch.getAttribute('userId');

                        self.$setStatus(userId, userStatus).catch(function() {
                            if (userStatus) {
                                Switch.setSilentOff();
                            } else {
                                Switch.setSilentOn();
                            }
                        });
                    };

                    const edit = function(e) {
                        e.stop();

                        self.$openCustomer(e.target.get('data-userid'));
                    };

                    for (let i = 0, len = result.data.length; i < len; i++) {
                        result.data[i].status = new QUISwitch({
                            status: result.data[i].status,
                            userId: result.data[i].user_uuid,
                            events: {
                                onChange: onChange
                            }
                        });

                        if (self.getAttribute('submittable')) {
                            result.data[i].submit_button = new Element('span', {
                                'class': 'fa fa-edit',
                                title: QUILocale.get(lg, 'window.customer.edit.button'),
                                'data-userid': result.data[i].user_uuid,
                                events: {
                                    click: edit
                                },
                                styles: {
                                    cursor: 'pointer',
                                    textAlign: 'center',
                                    width: 50
                                }
                            });
                        }
                    }

                    self.$Grid.setData(result);
                    self.$updateDeleteButton();
                    finish();
                }, {
                    package: 'quiqqer/customer',
                    params: JSON.encode(params),
                    onError: finish
                });
            });
        },

        /**
         * event: grid edit complete
         *
         * @param data
         */
        $editComplete: function(data) {
            const self = this,
                rowData = this.$Grid.getDataByRow(data.row),
                attributes = {},
                attribute = data.columnModel.dataIndex;

            switch (attribute) {
                case 'firstname':
                case 'lastname':
                case 'email':
                case 'username':
                    attributes[attribute] = data.input.value;
                    break;
            }

            this.$Grid.disable();

            return new Promise(function(resolve) {
                QUIAjax.post('package_quiqqer_customer_ajax_backend_customer_instantSave', function() {
                    self.$enableGrid();
                    resolve();
                }, {
                    'package': 'quiqqer/customer',
                    userId: rowData.customerId,
                    data: JSON.encode(attributes),
                    onError: function() {
                        rowData[attribute] = data.oldvalue;
                        self.$Grid.setDataByRow(data.row, rowData);
                        self.$enableGrid();
                    }
                });
            });
        },

        /**
         * Set user active status
         *
         * @param userId
         * @param status
         * @return {Promise}
         */
        $setStatus: function(userId, status) {
            const self = this;

            this.$Grid.disable();

            return new Promise(function(resolve, reject) {
                QUIAjax.post('ajax_users_save', function() {
                    self.$enableGrid();
                    resolve();
                }, {
                    uid: userId,
                    attributes: JSON.encode({
                        active: status
                    }),
                    onError: function(err) {
                        self.$enableGrid();
                        reject(err);
                    }
                });
            });
        },

        /**
         * add the user to the customer group
         *
         * @param userId
         */
        $addToCustomer: function(userId) {
            this.$Grid.disable();

            CustomerHandler.addToCustomer(userId).then(function() {
                this.refresh();
                this.$enableGrid();
            }.bind(this));
        },

        /**
         * remove the user to the customer group
         *
         * @param userId
         */
        $removeFromCustomer: function(userId) {
            this.$Grid.disable();

            CustomerHandler.removeFromCustomer(userId).then(function() {
                this.refresh();
                this.$enableGrid();
            }.bind(this));
        },

        /**
         * opens the user group edit window
         *
         * @param userId
         */
        $editUserGroups: function(userId) {
            const self = this;

            require([
                'package/quiqqer/customer/bin/backend/controls/users/UserGroupsWindow'
            ], function(Window) {
                new Window({
                    userId: userId,
                    events: {
                        onSubmit: self.refresh
                    }
                }).open();
            });
        },

        /**
         * Opens the Customer
         *
         * @param userId
         */
        $openCustomer: function(userId) {
            if (!userId) {
                return;
            }

            const self = this;

            this.fireEvent('customerOpenBegin', [
                this,
                userId
            ]);

            if (!self.isInWindow()) {
                require([
                    'utils/Panels',
                    'package/quiqqer/customer/bin/backend/controls/customer/Panel'
                ], (PanelUtils, Panel) => {
                    PanelUtils.openPanelInTasks(
                        new Panel({
                            userId: userId
                        })
                    );
                });

                return;
            }

            this.closeFilter();

            moofx([
                this.$SearchContainer,
                this.$Results
            ]).animate({
                opacity: 0
            }, {
                duration: 200,
                callback: () => {
                    this.$SearchContainer.hidden = true;
                    this.$Results.hidden = true;
                }
            });


            require([
                'package/quiqqer/customer/bin/backend/controls/customer/Panel'
            ], function(Panel) {
                const Container = new Element('div', {
                    'class': 'quiqqer-customer-administration-customer',
                    styles: {
                        opacity: 0
                    }
                }).inject(self.getElm());

                self.$CustomerPanel = new Panel({
                    header: false,
                    userId: userId,
                    showUserButton: true,
                    showDeleteButton: false,
                    'hide-loader': true,
                    events: {
                        onLoaded: () => {
                            self.fireEvent('customerOpenEnd', [
                                this,
                                userId,
                                self.$CustomerPanel
                            ]);

                            moofx(Container).animate({
                                opacity: 1
                            });
                        },
                        onError: (Instance) => {
                            if (!Instance.$User) {
                                self.setAttribute('customerId', false);
                            }
                        }
                    }
                });

                self.$CustomerPanel.inject(Container);

                self.fireEvent('customerOpen', [
                    this,
                    userId,
                    self.$CustomerPanel
                ]);

                self.$CustomerPanel.fireEvent('show');
            });
        },

        /**
         * Close the customer panel, if a customer panel exist
         */
        closeCustomer: function() {
            if (!this.$CustomerPanel) {
                return;
            }

            const Container = this.$CustomerPanel.getElm().getParent();
            const hideCustomer = new Promise((resolve) => {
                moofx(Container).animate({
                    opacity: 0
                }, {
                    callback: resolve
                });
            });

            this.$SearchContainer.hidden = false;
            this.$SearchContainer.style.removeProperty('opacity');
            this.$Results.hidden = false;
            this.$Results.style.removeProperty('opacity');
            this.resize();

            Promise.all([
                this.refresh(),
                hideCustomer
            ]).then(() => {
                this.$enableGrid();

                this.$CustomerPanel = null;
                Container.destroy();
            });
        },

        /**
         *
         * @param event
         * @param GridInstance
         */
        $gridDblClickBegin: function(event, GridInstance) {
            if (!this.getAttribute('editable')) {
                GridInstance.setAttribute('editable', false);
            } else {
                GridInstance.setAttribute('editable', true);
            }
        },

        /**
         * event: on dbl click at grid
         *
         * @param {object} data - cell data
         */
        $gridDblClick: function(data) {
            if (typeof data === 'undefined' && typeof data.cell === 'undefined') {
                return;
            }

            const isInWindow = !!this.getElm().getParent('.qui-window-popup');
            const rowData = this.$Grid.getDataByRow(data.row);

            // if no editable, every dbl click opens the customer
            if (!this.getAttribute('editable')) {
                if (isInWindow) {
                    this.fireEvent('submit', [this]);
                    return;
                }

                this.$openCustomer(rowData.user_uuid);
                return;
            }

            if (data.cell.get('data-index') === 'customerId' || data.cell.get('data-index') === 'regdate') {
                if (isInWindow) {
                    this.fireEvent('submit', [this]);
                    return;
                }

                this.$openCustomer(rowData.user_uuid);
                return;
            }

            if (this.getAttribute('editable') === false &&
                (data.cell.get('data-index') === 'firstname' ||
                    data.cell.get('data-index') === 'lastname' ||
                    data.cell.get('data-index') === 'usergroup_display' ||
                    data.cell.get('data-index') === 'email')) {
                if (isInWindow) {
                    this.fireEvent('submit', [this]);
                    return;
                }

                this.$openCustomer(rowData.user_uuid);
                return;
            }


            if (data.cell.get('data-index') === 'usergroup_display') {
                const self = this,
                    Cell = data.cell,
                    position = Cell.getPosition();

                const Menu = new ContextMenu({
                    events: {
                        onBlur: function() {
                            Menu.hide();
                            Menu.destroy();
                        }
                    }
                });

                if (rowData.usergroup.indexOf(this.$customerGroup) === -1) {
                    Menu.appendChild(
                        new ContextMenuItem({
                            icon: 'fa fa-user-o',
                            text: QUILocale.get(lg, 'administration.contextMenu.add.to.customer'),
                            events: {
                                onClick: function() {
                                    self.$addToCustomer(rowData.customerId);
                                }
                            }
                        })
                    );
                } else {
                    Menu.appendChild(
                        new ContextMenuItem({
                            icon: 'fa fa-user-o',
                            text: QUILocale.get(lg, 'administration.contextMenu.remove.from.customer'),
                            events: {
                                onClick: function() {
                                    self.$removeFromCustomer(rowData.customerId);
                                }
                            }
                        })
                    );
                }

                Menu.appendChild(
                    new ContextMenuItem({
                        icon: 'fa fa-users',
                        text: QUILocale.get(lg, 'administration.contextMenu.groups'),
                        events: {
                            onClick: function() {
                                self.$editUserGroups(rowData.customerId);
                            }
                        }
                    })
                );

                Menu.appendChild(
                    new ContextMenuItem({
                        icon: 'fa fa-user',
                        text: QUILocale.get(lg, 'administration.contextMenu.user'),
                        events: {
                            onClick: function() {
                                self.$openCustomer(rowData.user_uuid);
                            }
                        }
                    })
                );

                Menu.inject(document.body);
                Menu.setPosition(position.x, position.y + 30);
                Menu.setTitle(rowData.customerId);
                Menu.show();
                Menu.focus();
            }
        },

        $enableGrid: function() {
            this.$Grid.enable();
            this.$updateDeleteButton();
        },

        $getCustomerIdForDeletion: function() {
            const selected = this.$Grid.getSelectedIndices();

            if (selected.length !== 1) {
                return null;
            }

            const row = selected[0];
            const customer = this.$Grid.getDataByRow(row);

            if (!customer || this.$Grid.isHidden(row)) {
                return null;
            }

            return customer.user_uuid || null;
        },

        $updateDeleteButton: function() {
            const DeleteButton = this.$Grid.getButton('delete');

            if (this.$getCustomerIdForDeletion()) {
                DeleteButton.enable();
            } else {
                DeleteButton.disable();
            }
        },

        /**
         * event: on grid click
         */
        $gridClick: function() {
            this.$updateDeleteButton();
            this.fireEvent('onCustomerSelect', [this, this.$Grid.getSelectedData()]);
        },

        /**
         * opens the add customer window
         */
        openAddWindow: function() {
            const self = this;

            require([
                'package/quiqqer/customer/bin/backend/controls/create/CustomerWindow'
            ], function(CustomerWindow) {
                new CustomerWindow({
                    events: {
                        onSubmit: function(Instance, customerId) {
                            self.refresh();
                            self.$openCustomer(customerId);
                        }
                    }
                }).open();
            });
        },

        /**
         * opens the customer delete window
         */
        openDeleteWindow: function() {
            const self = this;
            const customerId = this.$getCustomerIdForDeletion();

            if (!customerId) {
                this.$updateDeleteButton();
                return;
            }

            new QUIConfirm({
                title: QUILocale.get(lg, 'customer.window.delete.title'),
                text: QUILocale.get(lg, 'customer.window.delete.text'),
                information: QUILocale.get(lg, 'customer.window.delete.information'),
                icon: 'fa fa-trash',
                texticon: 'fa fa-trash',
                maxHeight: 400,
                maxWidth: 600,
                autoclose: false,
                events: {
                    onSubmit: function(Win) {
                        Win.Loader.show();

                        Users.deleteUsers([customerId]).then(function() {
                            Win.close();
                            self.refresh();
                        });
                    }
                }
            }).open();
        },

        toggleFilter: function() {
            if (!this.$Filters.hidden) {
                this.closeFilter();
                return;
            }

            this.$Filters.hidden = false;
            this.$FilterButton.setAttribute('aria-expanded', 'true');
            this.$Filters.querySelector('[data-name="only-customer"]').focus();
            document.addEventListener('pointerdown', this.$closeFilterOnOutsideClick);
        },

        $closeFilterOnOutsideClick: function(event) {
            if (!this.$Filters.contains(event.target) && !this.$FilterButton.contains(event.target)) {
                this.closeFilter();
            }
        },

        closeFilter: function() {
            if (!this.$Filters || this.$Filters.hidden) {
                return;
            }

            this.$Filters.hidden = true;
            this.$FilterButton.setAttribute('aria-expanded', 'false');
            document.removeEventListener('pointerdown', this.$closeFilterOnOutsideClick);
        }
    });
});
