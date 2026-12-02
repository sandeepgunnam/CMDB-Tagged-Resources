api.controller = function ($scope, $location, $timeout, $window) {
    var c = this;

    c.mode = c.data.mode || 'app';
    c.appInput = c.data.q_app || '';
    c.includeIndirect = c.data.q_indirect !== false;
    c.manager = {
        name: 'manager',
        value: c.data.q_manager || '',
        displayValue: c.data.manager ? c.data.manager.name : ''
    };
    c.filterText = '';
    c.statusFilter = 'all';
    c.sort = {};          // platform key -> { field, desc }
    c.collapsed = {};     // platform key -> true
    c.suggestions = [];
    c.selected = null;
    c.chain = [];
    c.loading = false;

    c.statusChips = [
        { value: 'all', label: 'All statuses' },
        { value: '1', label: 'Operational' },
        { value: '2', label: 'Non-operational' },
        { value: 'other', label: 'Other' }
    ];

    c.columns = [
        { field: 'name', label: 'Name' },
        { field: 'cls_label', label: 'Resource type' },
        { field: 'region', label: 'Region / cluster' },
        { field: 'install_status', label: 'Install status' },
        { field: 'operational_status', label: 'Operational status' },
        { field: 'last_discovered_sort', label: 'Last discovered' }
    ];

    c.setMode = function (mode) {
        if (c.mode === mode) return;
        c.mode = mode;
        c.suggestions = [];
    };

    c.search = function () {
        if (c.mode === 'app' && !c.appInput) return;
        if (c.mode === 'mgr' && !c.manager.value) return;
        c.suggestions = [];
        c.loading = true;
        c.data.action = 'search';
        c.data.q_mode = c.mode;
        c.data.q_app = c.appInput;
        c.data.q_manager = c.manager.value;
        c.data.q_indirect = c.includeIndirect;
        c.server.update().then(function () {
            c.loading = false;
            c.data.action = null;
            c.closeDetail();
            if (c.data.business_app) c.appInput = c.data.business_app.app_id;
            var params = c.mode === 'app'
                ? { app: c.appInput, mode: null, manager: null, indirect: null }
                : { manager: c.manager.value, mode: 'mgr', indirect: c.includeIndirect ? null : 'false', app: null };
            angular.forEach(params, function (v, k) { $location.search(k, v); });
            c.recompute();
        });
    };

    // ---------- application ID suggestions ----------
    var suggestTimer;
    c.onAppTyping = function () {
        if (suggestTimer) $timeout.cancel(suggestTimer);
        var term = c.appInput;
        if (!term || term.length < 2) { c.suggestions = []; return; }
        suggestTimer = $timeout(function () {
            c.server.get({ action: 'suggest', term: term }).then(function (r) {
                if (term === c.appInput) c.suggestions = (r.data && r.data.suggestions) || [];
            });
        }, 250);
    };
    c.pickSuggestion = function (s) {
        c.appInput = s.app_id;
        c.suggestions = [];
        c.search();
    };
    c.onAppKey = function (e) {
        if (e.keyCode === 27) c.suggestions = [];
    };

    $scope.$on('field.change', function (evt, parms) {
        if (parms.field && parms.field.name === 'manager' && c.manager.value) c.search();
    });

    // ---------- filtering, grouping, sorting ----------
    c.recompute = function () {
        var text = (c.filterText || '').toLowerCase();
        var rows = (c.data.results || []).filter(function (r) {
            if (c.statusFilter === 'other' && (r.op_value === '1' || r.op_value === '2')) return false;
            if (c.statusFilter !== 'all' && c.statusFilter !== 'other' && r.op_value !== c.statusFilter) return false;
            if (!text) return true;
            var hay = [r.name, r.cls_label, r.region, r.owner, r.install_status, r.operational_status]
                .concat(r.apps.map(function (a) { return a.value + ' ' + a.name; })).join(' ').toLowerCase();
            return hay.indexOf(text) > -1;
        });
        c.visibleCount = rows.length;
        c.sections = (c.data.platforms || []).map(function (p) {
            var list = rows.filter(function (r) { return r.platform === p.key; });
            var s = c.sort[p.key];
            if (s) {
                list.sort(function (a, b) {
                    var x = (a[s.field] || '').toLowerCase(), y = (b[s.field] || '').toLowerCase();
                    return (x > y ? 1 : x < y ? -1 : 0) * (s.desc ? -1 : 1);
                });
            }
            var types = {};
            list.forEach(function (r) { types[r.cls_label] = (types[r.cls_label] || 0) + 1; });
            return {
                platform: p,
                rows: list,
                typeSummary: Object.keys(types).map(function (k) { return types[k] + ' ' + k; }).join(' · ')
            };
        });
        var total = c.data.summary ? c.data.summary.total : 0;
        c.split = (c.data.platforms || []).map(function (p) {
            return { platform: p, pct: total ? Math.round(p.count / total * 1000) / 10 : 0 };
        });
    };

    c.setStatus = function (v) {
        c.statusFilter = v;
        c.recompute();
    };

    c.sortBy = function (platformKey, field) {
        var s = c.sort[platformKey];
        c.sort[platformKey] = { field: field, desc: !!(s && s.field === field && !s.desc) };
        c.recompute();
    };

    c.sortState = function (platformKey, field) {
        var s = c.sort[platformKey];
        if (!s || s.field !== field) return 'none';
        return s.desc ? 'descending' : 'ascending';
    };

    c.toggleSection = function (key) {
        c.collapsed[key] = !c.collapsed[key];
    };

    // ---------- detail panel ----------
    c.openDetail = function (row) {
        c.selected = row;
        c.chain = [];
        if (row.owner_id) {
            c.server.get({ action: 'chain', user: row.owner_id }).then(function (r) {
                if (c.selected === row) c.chain = (r.data && r.data.chain) || [];
            });
        }
        $timeout(function () {
            var btn = $window.document.getElementById('trx-detail-close');
            if (btn) btn.focus();
        });
    };
    c.closeDetail = function () {
        c.selected = null;
    };
    c.isAppKey = function (tag) {
        return tag.is_app;
    };
    c.recordUrl = function (row) {
        return '/nav_to.do?uri=' + encodeURIComponent(row.cls + '.do?sys_id=' + row.sys_id);
    };
    function onKey(e) {
        if (e.keyCode === 27 && c.selected) $scope.$apply(c.closeDetail);
    }
    angular.element($window.document).on('keydown', onKey);
    $scope.$on('$destroy', function () {
        angular.element($window.document).off('keydown', onKey);
    });

    // ---------- CSV export ----------
    c.exportCsv = function () {
        var head = ['Platform', 'Name', 'Resource type', 'Class', 'Region / cluster', 'Install status',
            'Operational status', 'Last discovered', 'Application ID', 'Owner', 'Tag flags'];
        var lines = [head];
        (c.sections || []).forEach(function (s) {
            s.rows.forEach(function (r) {
                lines.push([s.platform.label, r.name, r.cls_label, r.cls, r.region, r.install_status,
                    r.operational_status, r.last_discovered,
                    r.apps.map(function (a) { return a.value; }).join(' | '), r.owner, r.flags.join(' | ')]);
            });
        });
        var csv = lines.map(function (l) {
            return l.map(function (v) { return '"' + String(v === null || v === undefined ? '' : v).replace(/"/g, '""') + '"'; }).join(',');
        }).join('\r\n');
        var blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
        var name = 'tagged-resources-' + (c.mode === 'app' ? (c.data.app_value || 'app') : 'team') + '.csv';
        if ($window.navigator.msSaveBlob) { $window.navigator.msSaveBlob(blob, name); return; }
        var a = $window.document.createElement('a');
        a.href = $window.URL.createObjectURL(blob);
        a.download = name;
        $window.document.body.appendChild(a);
        a.click();
        $timeout(function () { $window.URL.revokeObjectURL(a.href); a.remove(); });
    };

    c.recompute();
};
