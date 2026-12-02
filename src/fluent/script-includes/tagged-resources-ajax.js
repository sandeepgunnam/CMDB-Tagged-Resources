/*
 * TaggedResourcesAjax - server side of the "Tagged Resources" UI Page.
 *
 * Called from the page with GlideAjax:
 *   search  - sysparm_mode=app|mgr, sysparm_app, sysparm_manager, sysparm_indirect
 *   suggest - sysparm_term  (Application ID / business app name suggestions)
 *
 * Same data rules as the Service Portal widget:
 *   - Tags:      cmdb_key_value rows with key app_id, AppID or application_id
 *   - App name:  cmdb_ci_business_app.u_application_id = tag value
 *   - Team:      sys_user.manager, walked down up to 6 levels
 *   - Owner:     cmdb_ci.owned_by
 *   - Platform:  nearest related CI (cmdb_rel_ci, up to 3 hops) of class
 *                cmdb_ci_aws_datacenter (AWS), cmdb_ci_google_datacenter (Google Cloud),
 *                cmdb_ci_azure_datacenter (Azure) or cmdb_ci_kubernetes_cluster (OpenShift)
 */
var TaggedResourcesAjax = Class.create();

TaggedResourcesAjax.prototype = Object.extendsObject(global.AbstractAjaxProcessor, {

    APP_KEYS: ['app_id', 'AppID', 'application_id','APPID'],
    STANDARD_KEY: 'app_id',
    ROLE: 'x_2224913_tagres.viewer',
    MAX_RESULTS: 2000,
    MAX_TEAM_DEPTH: 6,
    MAX_HOPS: 3,
    CHUNK: 400,

    PLATFORMS: {
        AWS: { label: 'AWS', order: 1 },
        GCP: { label: 'Google Cloud', order: 2 },
        K8S: { label: 'OpenShift', order: 3 },
        AZURE: { label: 'Azure', order: 4 },
        OTHER: { label: 'Other / not linked to a cloud', order: 9 }
    },
    CLOUD_ANCHORS: {
        cmdb_ci_aws_datacenter: 'AWS',
        cmdb_ci_google_datacenter: 'GCP',
        cmdb_ci_azure_datacenter: 'AZURE'
    },
    K8S_CLUSTER: 'cmdb_ci_kubernetes_cluster',

    // ------------------------------------------------------------------ AJAX methods

    search: function () {
        if (!gs.hasRole(this.ROLE)) return this._json({ error: 'You need the ' + this.ROLE + ' role to use this page.' });

        var mode = this.getParameter('sysparm_mode') === 'mgr' ? 'mgr' : 'app';
        var out = { mode: mode, message: '', business_app: null, manager: null, team_count: 0, platforms: [], summary: { total: 0, flags: 0 }, truncated: false };
        var hits = null;

        if (mode === 'app') {
            var q = this._trim(this.getParameter('sysparm_app'));
            if (!q) return this._json({ error: 'Enter an Application ID.' });
            var app = this._findBusinessApp(q);
            out.business_app = app;
            var value = app ? app.app_id : q;
            out.searched_for = value;
            hits = this._findTaggedCis(function (gr) { gr.addQuery('value', value); });
            if (!app) out.message = 'No business application has Application ID "' + value + '". Showing resources tagged with this value.';
        } else {
            var managerId = this._trim(this.getParameter('sysparm_manager'));
            if (!managerId) return this._json({ error: 'Choose a manager.' });
            var indirect = this.getParameter('sysparm_indirect') !== 'false';
            var mgr = new GlideRecord('sys_user');
            if (!mgr.get(managerId)) return this._json({ error: 'Manager not found.' });
            out.manager = { sys_id: managerId, name: mgr.getValue('name') };
            var team = this._getTeam(managerId, indirect);
            out.team_count = team.length;
            out.searched_for = mgr.getValue('name');
            if (!team.length) {
                out.message = 'This person has no reports.';
                return this._json(out);
            }
            hits = {};
            for (var i = 0; i < team.length; i += this.CHUNK) {
                var part = team.slice(i, i + this.CHUNK).join(',');
                var h = this._findTaggedCis(function (gr) { gr.addQuery('configuration_item.owned_by', 'IN', part); });
                for (var k in h) hits[k] = true;
            }
        }

        var ids = Object.keys(hits);
        if (ids.length > this.MAX_RESULTS) {
            out.truncated = true;
            ids = ids.slice(0, this.MAX_RESULTS);
        }
        if (!ids.length) return this._json(out);

        this._buildResults(ids, out);
        return this._json(out);
    },

    suggest: function () {
        var out = [];
        if (!gs.hasRole(this.ROLE)) return this._json(out);
        var term = this._trim(this.getParameter('sysparm_term'));
        if (term.length < 2 || !this._appFieldOk()) return this._json(out);
        var gr = new GlideRecord('cmdb_ci_business_app');
        gr.addQuery('u_application_id', 'STARTSWITH', term).addOrCondition('name', 'CONTAINS', term);
        gr.addNotNullQuery('u_application_id');
        gr.orderBy('u_application_id');
        gr.setLimit(10);
        gr.query();
        while (gr.next()) out.push({ app_id: gr.getValue('u_application_id'), name: gr.getValue('name') });
        return this._json(out);
    },

    // ------------------------------------------------------------------ results

    _buildResults: function (ids, out) {
        var self = this;
        var tagsByCi = this._loadTags(ids);
        var cis = this._loadCis(ids);
        var placement = this._resolvePlatforms(cis);

        var appValues = {};
        cis.forEach(function (ci) {
            (tagsByCi[ci.sys_id] || []).forEach(function (t) { if (t.is_app) appValues[self._norm(t.value)] = true; });
        });
        var appNames = this._businessAppNames(Object.keys(appValues));

        var groups = {};
        cis.forEach(function (ci) {
            var tags = tagsByCi[ci.sys_id] || [];
            var appTags = tags.filter(function (t) { return t.is_app; });
            var distinct = {};
            appTags.forEach(function (t) { distinct[self._norm(t.value)] = t.value; });
            var values = Object.keys(distinct);

            var issues = [];
            if (values.length > 1) issues.push('Tagged with more than one application (' + values.join(', ') + ')');
            appTags.forEach(function (t) {
                if (t.key !== self.STANDARD_KEY) issues.push('Uses tag "' + t.key + '" instead of "' + self.STANDARD_KEY + '"');
                if (t.value !== self._trim(t.value)) issues.push('Value has extra spaces');
                else if (t.value !== t.value.toUpperCase()) issues.push('Lower-case value "' + t.value + '"');
            });

            var p = placement[ci.sys_id];
            var g = groups[p.platform] = groups[p.platform] || {
                key: p.platform, label: self.PLATFORMS[p.platform].label, order: self.PLATFORMS[p.platform].order, rows: []
            };
            g.rows.push({
                sys_id: ci.sys_id,
                table: ci.cls,
                name: ci.name,
                type: ci.cls_label,
                location: p.location,
                applications: values.map(function (v) { return appNames[v] ? distinct[v] + ' (' + appNames[v] + ')' : distinct[v]; }).join(', '),
                owner: ci.owner,
                status: ci.status,
                status_value: ci.status_value,
                last_discovered: ci.last_discovered,
                issues: issues
            });
            out.summary.total++;
            if (issues.length) out.summary.flags++;
        });

        out.platforms = Object.keys(groups).map(function (k) { return groups[k]; })
            .sort(function (a, b) { return a.order - b.order; });
        out.platforms.forEach(function (g) {
            g.rows.sort(function (a, b) { return a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1; });
        });
    },

    _findTaggedCis: function (addFilter) {
        var out = {};
        var gr = new GlideRecord('cmdb_key_value');
        gr.addQuery('key', 'IN', this.APP_KEYS.join(','));
        addFilter(gr);
        gr.setLimit(this.MAX_RESULTS * 3);
        gr.query();
        while (gr.next()) {
            var ci = gr.getValue('configuration_item');
            if (ci) out[ci] = true;
        }
        return out;
    },

    _loadTags: function (ids) {
        var out = {};
        var lowerKeys = this.APP_KEYS.map(function (k) { return k.toLowerCase(); });
        for (var i = 0; i < ids.length; i += this.CHUNK) {
            var gr = new GlideRecord('cmdb_key_value');
            gr.addQuery('configuration_item', 'IN', ids.slice(i, i + this.CHUNK).join(','));
            gr.addQuery('key', 'IN', this.APP_KEYS.join(','));
            gr.query();
            while (gr.next()) {
                var ci = gr.getValue('configuration_item');
                var key = gr.getValue('key') || '';
                (out[ci] = out[ci] || []).push({
                    key: key,
                    value: gr.getValue('value') || '',
                    is_app: lowerKeys.indexOf(key.toLowerCase()) > -1
                });
            }
        }
        return out;
    },

    _loadCis: function (ids) {
        var out = [];
        for (var i = 0; i < ids.length; i += this.CHUNK) {
            var gr = new GlideRecord('cmdb_ci');
            gr.addQuery('sys_id', 'IN', ids.slice(i, i + this.CHUNK).join(','));
            gr.query();
            while (gr.next()) {
                out.push({
                    sys_id: gr.getUniqueValue(),
                    name: gr.getValue('name') || '(no name)',
                    cls: gr.getValue('sys_class_name'),
                    cls_label: gr.getDisplayValue('sys_class_name'),
                    status: gr.getDisplayValue('operational_status'),
                    status_value: gr.getValue('operational_status') || '',
                    last_discovered: gr.getDisplayValue('last_discovered'),
                    owner: gr.getDisplayValue('owned_by')
                });
            }
        }
        return out;
    },

    // Walks cmdb_rel_ci (both directions) until it reaches a cloud datacenter or an OpenShift cluster.
    _resolvePlatforms: function (list) {
        var self = this;
        var result = {};   // ci -> { platform, anchor }
        var wantK8s = {};
        var frontier = {}; // node -> [origin ci]
        var seen = {};     // "node|origin" pairs already visited

        list.forEach(function (ci) {
            wantK8s[ci.sys_id] = self._isK8s(ci.cls);
            var own = self._anchorPlatform(ci.cls, wantK8s[ci.sys_id]);
            if (own) result[ci.sys_id] = { platform: own, anchor: ci.sys_id };
            else { frontier[ci.sys_id] = [ci.sys_id]; seen[ci.sys_id + '|' + ci.sys_id] = true; }
        });

        for (var hop = 0; hop < this.MAX_HOPS; hop++) {
            var nodes = Object.keys(frontier);
            if (!nodes.length) break;
            var next = {};
            for (var i = 0; i < nodes.length; i += this.CHUNK) {
                var part = nodes.slice(i, i + this.CHUNK).join(',');
                ['parent', 'child'].forEach(function (side) {
                    var other = side === 'parent' ? 'child' : 'parent';
                    var rel = new GlideRecord('cmdb_rel_ci');
                    rel.addQuery(side, 'IN', part);
                    rel.setLimit(20000);
                    rel.query();
                    while (rel.next()) {
                        var from = rel.getValue(side);
                        var to = rel.getValue(other);
                        if (!to) continue;
                        var toCls = rel.getElement(other + '.sys_class_name').toString();
                        (frontier[from] || []).forEach(function (origin) {
                            if (result[origin]) return;
                            var p = self._anchorPlatform(toCls, wantK8s[origin]);
                            if (p) result[origin] = { platform: p, anchor: to };
                            else if (!seen[to + '|' + origin]) (next[to] = next[to] || []).push(origin);
                        });
                    }
                });
            }
            frontier = {};
            for (var n in next) {
                next[n].forEach(function (o) { seen[n + '|' + o] = true; });
                var open = next[n].filter(function (o) { return !result[o]; });
                if (open.length) frontier[n] = open;
            }
        }

        var anchors = {};
        for (var r in result) anchors[result[r].anchor] = true;
        var names = this._anchorNames(Object.keys(anchors));

        var out = {};
        list.forEach(function (ci) {
            var hit = result[ci.sys_id];
            out[ci.sys_id] = hit
                ? { platform: hit.platform, location: names[hit.anchor] || '' }
                : { platform: self._classFallback(ci.cls), location: '' };
        });
        return out;
    },

    // Region for cloud datacenters, name for clusters.
    _anchorNames: function (ids) {
        var out = {};
        if (!ids.length) return out;
        var gr = new GlideRecord('cmdb_ci');
        gr.addQuery('sys_id', 'IN', ids.join(','));
        gr.query();
        while (gr.next()) out[gr.getUniqueValue()] = gr.getValue('name') || '';
        var dc = new GlideRecord('cmdb_ci_logical_datacenter');
        dc.addQuery('sys_id', 'IN', ids.join(','));
        dc.query();
        while (dc.next()) if (dc.getValue('region')) out[dc.getUniqueValue()] = dc.getValue('region');
        return out;
    },

    _anchorPlatform: function (cls, wantK8s) {
        if (wantK8s) return cls === this.K8S_CLUSTER ? 'K8S' : null;
        return this.CLOUD_ANCHORS[cls] || null;
    },

    _isK8s: function (cls) {
        return (cls || '').indexOf('cmdb_ci_kubernetes') === 0;
    },

    _classFallback: function (cls) {
        cls = (cls || '').toLowerCase();
        if (this._isK8s(cls) || cls.indexOf('openshift') > -1) return 'K8S';
        if (cls.indexOf('aws') > -1 || cls.indexOf('amazon') > -1) return 'AWS';
        if (cls.indexOf('gcp') > -1 || cls.indexOf('google') > -1) return 'GCP';
        if (cls.indexOf('azure') > -1) return 'AZURE';
        return 'OTHER';
    },

    // ------------------------------------------------------------------ business apps and people

    _appFieldOk: function () {
        // u_application_id is a custom field; if it is missing, a query on it would match every record
        return new GlideRecord('cmdb_ci_business_app').isValidField('u_application_id');
    },

    _findBusinessApp: function (q) {
        if (!this._appFieldOk()) return null;
        var gr = new GlideRecord('cmdb_ci_business_app');
        gr.addQuery('u_application_id', q);
        gr.setLimit(1);
        gr.query();
        if (!gr.next()) {
            gr = new GlideRecord('cmdb_ci_business_app');
            gr.addQuery('name', q);
            gr.addNotNullQuery('u_application_id');
            gr.setLimit(1);
            gr.query();
            if (!gr.next()) return null;
        }
        return {
            sys_id: gr.getUniqueValue(),
            app_id: gr.getValue('u_application_id'),
            name: gr.getValue('name'),
            owner: gr.getDisplayValue('owned_by')
        };
    },

    _businessAppNames: function (values) {
        var out = {};
        if (!values.length || !this._appFieldOk()) return out;
        var gr = new GlideRecord('cmdb_ci_business_app');
        gr.addQuery('u_application_id', 'IN', values.join(','));
        gr.setLimit(1000);
        gr.query();
        while (gr.next()) out[this._norm(gr.getValue('u_application_id'))] = gr.getValue('name');
        return out;
    },

    // sys_ids of active people under the manager (direct only, or all levels)
    _getTeam: function (managerId, includeIndirect) {
        var out = [];
        var seen = {};
        seen[managerId] = true;
        var level = [managerId];
        for (var depth = 1; depth <= this.MAX_TEAM_DEPTH && level.length; depth++) {
            var next = [];
            for (var i = 0; i < level.length; i += this.CHUNK) {
                var gr = new GlideRecord('sys_user');
                gr.addQuery('manager', 'IN', level.slice(i, i + this.CHUNK).join(','));
                gr.addActiveQuery();
                gr.setLimit(5000);
                gr.query();
                while (gr.next()) {
                    var id = gr.getUniqueValue();
                    if (seen[id]) continue;
                    seen[id] = true;
                    out.push(id);
                    next.push(id);
                }
            }
            if (!includeIndirect) break;
            level = next;
        }
        return out;
    },

    // ------------------------------------------------------------------ helpers

    _json: function (o) {
        return JSON.stringify(o);
    },

    _trim: function (s) {
        return s === null || s === undefined ? '' : (s + '').replace(/^\s+|\s+$/g, '');
    },

    _norm: function (s) {
        return this._trim(s).toUpperCase();
    },

    type: 'TaggedResourcesAjax'
});
