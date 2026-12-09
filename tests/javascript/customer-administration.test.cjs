const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {test} = require('node:test');
const {runInNewContext} = require('node:vm');

const source = readFileSync(join(__dirname, '../../bin/backend/controls/Administration.js'), 'utf8');

function fixture() {
    let definition;
    const confirmations = [];
    const deleted = [];
    const dependencies = {
        Locale: {get: (group, key) => key},
        Users: {deleteUsers: (ids) => { deleted.push(...ids); return Promise.resolve(); }},
        'qui/controls/windows/Confirm': class {
            constructor(options) { this.options = options; }
            open() { confirmations.push(this.options); }
        }
    };

    runInNewContext(source, {
        Class: function(options) { return options; },
        define(name, modules, factory) {
            definition = factory(...modules.map(module => dependencies[module] || {}));
        }
    });

    const Button = {
        enable() { this.disabled = false; },
        disable() { this.disabled = true; }
    };
    const rows = [{user_uuid: 'first'}, {user_uuid: 'second'}];
    const Grid = {
        selected: [],
        hidden: [],
        enable: () => Button.enable(),
        getButton: () => Button,
        getSelectedIndices() { return this.selected; },
        getDataByRow: row => rows[row],
        isHidden(row) { return this.hidden.includes(row); },
        getSelectedData() { return this.selected.map(row => rows[row]); }
    };
    const control = Object.assign({}, definition, {$Grid: Grid, fireEvent() {}, refresh() {}});

    return {control, Grid, Button, confirmations, deleted};
}

test('delete requires exactly one selected, visible customer after enabling the grid', () => {
    const {control, Grid, Button} = fixture();

    control.$enableGrid();
    assert.equal(Button.disabled, true);

    Grid.selected = [0];
    control.$gridClick();
    assert.equal(Button.disabled, false);

    Grid.selected = [0, 1];
    control.$gridClick();
    assert.equal(Button.disabled, true);

    Grid.selected = [0];
    Grid.hidden = [0];
    control.$enableGrid();
    assert.equal(Button.disabled, true);
});

test('confirmation acts on the customer selected when it was opened', async () => {
    const {control, Grid, confirmations, deleted} = fixture();
    control.openDeleteWindow();
    assert.equal(confirmations.length, 0);

    Grid.selected = [0];
    control.openDeleteWindow();
    assert.equal(confirmations.length, 1);

    Grid.selected = [1];
    confirmations[0].events.onSubmit({Loader: {show() {}}, close() {}});
    await Promise.resolve();
    assert.deepEqual(deleted, ['first']);
});

test('panel resizing does not interrupt the loader while the first search starts', () => {
    let definition;
    const calls = [];
    const panelSource = readFileSync(join(__dirname, '../../bin/backend/controls/AdministrationPanel.js'), 'utf8');

    runInNewContext(panelSource, {
        Class: function(options) { return options; },
        define(name, modules, factory) {
            class Administration {
                constructor({events}) { this.events = events; }
                inject() {}
                resize() {}
                getSearchToolbar() {}
            }

            definition = factory({}, {}, Administration, {get: (group, key) => key});
        }
    });

    const panel = Object.assign({}, definition, {
        parent() {},
        setAttributes() {},
        addEvents(events) { this.events = events; },
        addButton() { this.events.onResize(); },
        getContent: () => ({set() {}, setStyle() {}}),
        getButtonBar: () => ({getElm: () => ({classList: {add() {}}}), setAttribute() {}}),
        Loader: {show() { calls.push('show'); }, hide() { calls.push('hide'); }}
    });

    panel.initialize();
    panel.$onInject();
    panel.$Administration.events.onRefreshBegin();
    panel.events.onResize();
    assert.deepEqual(calls, ['show']);

    panel.$Administration.events.onRefreshEnd();
    panel.$Administration.events.onRefreshBegin();
    panel.$Administration.events.onRefreshEnd();
    assert.deepEqual(calls, ['show', 'hide', 'show', 'hide']);
});
