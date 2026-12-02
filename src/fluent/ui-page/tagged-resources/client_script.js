// Tagged Resources UI Page - browser side.
// Calls the TaggedResourcesAjax script include and draws one table per platform.
// Deep links: ?sysparm_app=APP-001  or  ?sysparm_manager=<sys_user sys_id>&sysparm_indirect=false

var TR_AJAX = 'x_2224913_tagres.TaggedResourcesAjax';

function trMode() {
    return document.getElementById('tr_mode_mgr').checked ? 'mgr' : 'app';
}

function trShowMode() {
    var mgr = trMode() === 'mgr';
    document.getElementById('tr_app_row').style.display = mgr ? 'none' : '';
    document.getElementById('tr_mgr_row').style.display = mgr ? '' : 'none';
}

// Fill the Application ID suggestions as the user types.
var trSuggestTimer = null;
function trSuggest() {
    clearTimeout(trSuggestTimer);
    trSuggestTimer = setTimeout(function () {
        var term = document.getElementById('tr_app').value;
        if (term.length < 2) return;
        var ga = new GlideAjax(TR_AJAX);
        ga.addParam('sysparm_name', 'suggest');
        ga.addParam('sysparm_term', term);
        ga.getXMLAnswer(function (answer) {
            var list = JSON.parse(answer || '[]');
            var html = '';
            for (var i = 0; i < list.length; i++) {
                html += '<option value="' + trEsc(list[i].app_id) + '">' + trEsc(list[i].name) + '</option>';
            }
            document.getElementById('tr_app_list').innerHTML = html;
        });
    }, 250);
}

function trSearch() {
    var ga = new GlideAjax(TR_AJAX);
    ga.addParam('sysparm_name', 'search');
    ga.addParam('sysparm_mode', trMode());
    if (trMode() === 'app') {
        ga.addParam('sysparm_app', document.getElementById('tr_app').value);
    } else {
        ga.addParam('sysparm_manager', gel('tr_manager').value);
        ga.addParam('sysparm_indirect', document.getElementById('tr_indirect').checked ? 'true' : 'false');
    }
    document.getElementById('tr_results').innerHTML = '<p>Searching...</p>';
    ga.getXMLAnswer(function (answer) {
        trRender(JSON.parse(answer || '{}'));
    });
}

function trRender(data) {
    var el = document.getElementById('tr_results');
    if (data.error) {
        el.innerHTML = '<div class="tr-msg tr-error">' + trEsc(data.error) + '</div>';
        return;
    }

    var html = '';
    if (data.message) html += '<div class="tr-msg">' + trEsc(data.message) + '</div>';

    // What was searched
    if (data.business_app) {
        var a = data.business_app;
        html += '<div class="tr-box"><strong>' + trEsc(a.app_id) + '</strong> - ' + trEsc(a.name) +
            (a.owner ? ' &#183; Application owner: ' + trEsc(a.owner) : '') + '</div>';
    }
    if (data.manager) {
        var shown = gel('sys_display.tr_manager');
        if (shown && !shown.value) shown.value = data.manager.name; // filled in for deep links
        html += '<div class="tr-box">Resources owned by <strong>' + trEsc(data.manager.name) + '</strong>\'s team (' +
            data.team_count + ' people)</div>';
    }

    if (!data.summary || !data.summary.total) {
        el.innerHTML = html + '<p>No tagged resources found.</p>';
        return;
    }

    // One-line summary
    html += '<div class="tr-summary"><strong>' + data.summary.total + '</strong> resources on <strong>' +
        data.platforms.length + '</strong> platform(s)';
    if (data.summary.flags) html += ' &#183; <span class="tr-issue">' + data.summary.flags + ' with tag issues</span>';
    html += '</div>';
    if (data.truncated) html += '<div class="tr-msg">Only the first 2000 resources are shown.</div>';

    // One section per platform
    for (var p = 0; p < data.platforms.length; p++) {
        var g = data.platforms[p];
        html += '<div class="tr-platform tr-' + g.key + '"><h2>' + trEsc(g.label) + ' (' + g.rows.length + ')</h2>';
        html += '<table class="tr-table"><tr><th>Name</th><th>Type</th><th>Region / cluster</th><th>Application</th>' +
            '<th>Owner</th><th>Status</th><th>Last discovered</th><th>Tag issues</th></tr>';
        for (var r = 0; r < g.rows.length; r++) {
            var row = g.rows[r];
            html += '<tr>' +
                '<td><a href="' + trEsc(row.table) + '.do?sys_id=' + trEsc(row.sys_id) + '" target="_blank">' + trEsc(row.name) + '</a></td>' +
                '<td>' + trEsc(row.type) + '</td>' +
                '<td>' + trEsc(row.location) + '</td>' +
                '<td>' + trEsc(row.applications) + '</td>' +
                '<td>' + trEsc(row.owner) + '</td>' +
                '<td class="' + trStatusClass(row.status_value) + '">' + trEsc(row.status) + '</td>' +
                '<td>' + trEsc(row.last_discovered) + '</td>' +
                '<td class="tr-issue">' + trEsc(row.issues.join('; ')) + '</td>' +
                '</tr>';
        }
        html += '</table></div>';
    }
    el.innerHTML = html;
}

function trStatusClass(v) {
    if (v === '1') return 'tr-ok';      // Operational
    if (v === '2') return 'tr-bad';     // Non-Operational
    if (v === '3') return 'tr-warn';    // Repair in Progress
    return '';
}

function trEsc(s) {
    return String(s === null || s === undefined ? '' : s)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// Run a search straight away when the page is opened with a deep link.
addLoadEvent(function () {
    if (!document.getElementById('tr_results')) return; // no access
    var params = new URLSearchParams(window.location.search);
    var app = params.get('sysparm_app');
    var manager = params.get('sysparm_manager');
    if (app) {
        document.getElementById('tr_app').value = app;
        trSearch();
    } else if (manager) {
        document.getElementById('tr_mode_mgr').checked = true;
        trShowMode();
        gel('tr_manager').value = manager;
        if (params.get('sysparm_indirect') === 'false') document.getElementById('tr_indirect').checked = false;
        trSearch();
    }
});
