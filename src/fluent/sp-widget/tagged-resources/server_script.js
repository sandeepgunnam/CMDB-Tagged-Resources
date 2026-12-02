(function () {
    /*
     * Tagged Resources Explorer - widget server script
     *
     * Data model
     *  - cmdb_key_value: one row per tag (configuration_item -> cmdb_ci, key, value)
     *  - Application tag keys: options.app_tag_keys (default app_id, AppID, application_id)
     *  - cmdb_ci_business_app.u_application_id holds the same value used in the tags
     *  - Owner: cmdb_ci.<options.owner_field> (default owned_by), manager chain via sys_user.manager
     *  - Platform: nearest related CI (cmdb_rel_ci, both directions, up to 3 hops) of an anchor class:
     *      cmdb_ci_aws_datacenter -> AWS, cmdb_ci_google_datacenter -> GCP,
     *      cmdb_ci_azure_datacenter -> Azure, cmdb_ci_kubernetes_cluster -> OpenShift
     *    Falls back to the CI class name when no anchor is found.
     */

    // ---------- options ----------
    var APP_KEYS = splitList(options.app_tag_keys || 'app_id,AppID,application_id');
    var STANDARD_KEY = trim(options.standard_tag_key || 'app_id');
    var OWNER_FIELD = trim(options.owner_field || 'owned_by');
    var K8S_LABEL = trim(options.k8s_platform_label || 'OpenShift');
    var MAX_RESULTS = parseInt(options.max_results, 10) || 2000;
    var EXPECT_UPPER = options.expect_uppercase_ids !== false && options.expect_uppercase_ids !== 'false';
    var MAX_TEAM_DEPTH = 6;
    var MAX_HOPS = 3;
    var CHUNK = 400;
    // u_application_id is a custom field; if it is missing, an addQuery on it would be ignored and match every record
    var APP_FIELD_OK = new GlideRecord('cmdb_ci_business_app').isValidField('u_application_id');

    var PLATFORMS = {
        AWS: { label: 'AWS', css: 'aws', source: 'AWS Cloud Discovery', order: 1 },
        GCP: { label: 'Google Cloud', css: 'gcp', source: 'GCP Cloud Discovery', order: 2 },
        K8S: { label: K8S_LABEL, css: 'ocp', source: 'Kubernetes Discovery', order: 3 },
        AZURE: { label: 'Azure', css: 'azure', source: 'Azure Cloud Discovery', order: 4 },
        OTHER: { label: 'Other / unresolved', css: 'other', source: 'No cloud account or cluster relationship found', order: 9 }
    };
    var CLOUD_ANCHORS = {
        cmdb_ci_aws_datacenter: 'AWS',
        cmdb_ci_google_datacenter: 'GCP',
        cmdb_ci_azure_datacenter: 'AZURE'
    };
    var K8S_CLUSTER = 'cmdb_ci_kubernetes_cluster';
    var OP_STATUS_CLASS = {
        '1': 'trx-label--success',  // Operational
        '2': 'trx-label--danger',   // Non-Operational
        '3': 'trx-label--warning',  // Repair in Progress
        '4': 'trx-label--info',     // DR Standby
        '5': 'trx-label--info',     // Ready
        '6': 'trx-label--grey'      // Retired
    };

    // ---------- defaults ----------
    data.app_keys = APP_KEYS;
    data.standard_key = STANDARD_KEY;
    data.results = [];
    data.platforms = [];
    data.summary = { total: 0, apps: 0, owners: 0, operational: 0, flags: 0 };
    data.business_app = null;
    data.manager = null;
    data.team = [];
    data.team_count = 0;
    data.truncated = false;
    data.searched = false;
    data.message = '';

    // ---------- client actions ----------
    if (input && input.action === 'suggest') {
        data.suggestions = suggestApps(input.term);
        return;
    }
    if (input && input.action === 'chain') {
        data.chain = managerChain(input.user);
        return;
    }

    // ---------- resolve request ----------
    var mode, appQuery, managerId, indirect;
    if (input && input.action === 'search') {
        mode = input.q_mode === 'mgr' ? 'mgr' : 'app';
        appQuery = trim(input.q_app);
        managerId = trim(input.q_manager);
        indirect = input.q_indirect !== false && input.q_indirect !== 'false';
    } else {
        managerId = trim($sp.getParameter('manager'));
        appQuery = trim($sp.getParameter('app'));
        mode = $sp.getParameter('mode') === 'mgr' || (managerId && !appQuery) ? 'mgr' : 'app';
        indirect = $sp.getParameter('indirect') !== 'false';
    }
    data.mode = mode;
    data.q_app = appQuery;
    data.q_manager = managerId;
    data.q_indirect = indirect;

    var tagHits = null; // ci sys_id -> true

    if (mode === 'app' && appQuery) {
        data.searched = true;
        var app = findBusinessApp(appQuery);
        data.business_app = app;
        var value = app ? app.app_id : appQuery;
        data.app_value = value;
        tagHits = findTaggedCis(function (gr) {
            gr.addQuery('value', value);
        });
        if (!app) {
            data.message = 'No business application has u_application_id "' + value + '". Showing resources tagged with this value.';
        }
    } else if (mode === 'mgr' && managerId) {
        data.searched = true;
        var mgr = getUser(managerId);
        if (!mgr) {
            data.message = 'Manager not found.';
        } else {
            data.manager = mgr;
            var team = getTeam(managerId, indirect);
            data.team_count = team.length;
            data.team = team.slice(0, 60);
            if (team.length) {
                var ids = team.map(function (u) { return u.sys_id; });
                tagHits = {};
                for (var i = 0; i < ids.length; i += CHUNK) {
                    var part = ids.slice(i, i + CHUNK).join(',');
                    var hits = findTaggedCis(function (gr) {
                        gr.addQuery('configuration_item.' + OWNER_FIELD, 'IN', part);
                    });
                    for (var h in hits) tagHits[h] = true;
                }
            } else {
                data.message = 'This person has no reports in sys_user.';
            }
        }
    }

    if (!tagHits) return;

    var ciIds = Object.keys(tagHits);
    if (ciIds.length > MAX_RESULTS) {
        data.truncated = true;
        ciIds = ciIds.slice(0, MAX_RESULTS);
    }
    if (!ciIds.length) return;

    var tagsByCi = loadAllTags(ciIds);
    var cis = loadCis(ciIds);
    var placement = resolvePlatforms(cis);

    // business app names for every app value found (manager mode shows several apps)
    var appValues = {};
    cis.forEach(function (ci) {
        (tagsByCi[ci.sys_id] || []).forEach(function (t) {
            if (t.is_app) appValues[norm(t.value)] = true;
        });
    });
    var appNames = businessAppNames(Object.keys(appValues));

    var owners = {}, apps = {}, byPlatform = {};
    cis.forEach(function (ci) {
        var tags = tagsByCi[ci.sys_id] || [];
        var appTags = tags.filter(function (t) { return t.is_app; });
        var distinct = {};
        appTags.forEach(function (t) { distinct[norm(t.value)] = t.value; });
        var values = Object.keys(distinct);

        var flags = [];
        if (values.length > 1) flags.push('Conflicting application values: ' + values.join(', '));
        appTags.forEach(function (t) {
            if (t.key !== STANDARD_KEY) flags.push('Uses tag key "' + t.key + '" instead of "' + STANDARD_KEY + '"');
            if (t.value !== trim(t.value)) flags.push('Tag value has leading or trailing spaces');
            else if (EXPECT_UPPER && t.value !== t.value.toUpperCase()) flags.push('Lower-case value "' + t.value + '"');
        });

        var p = placement[ci.sys_id];
        var row = {
            sys_id: ci.sys_id,
            name: ci.name,
            cls: ci.cls,
            cls_label: ci.cls_label,
            platform: p.platform,
            platform_css: PLATFORMS[p.platform].css,
            region: p.region,
            install_status: ci.install_status,
            operational_status: ci.operational_status,
            op_value: ci.op_value,
            op_class: OP_STATUS_CLASS[ci.op_value] || 'trx-label--grey',
            last_discovered: ci.last_discovered,
            last_discovered_sort: ci.last_discovered_sort,
            owner: ci.owner,
            owner_id: ci.owner_id,
            apps: values.map(function (v) { return { value: distinct[v], name: appNames[v] || '' }; }),
            tags: tags,
            flags: flags
        };
        data.results.push(row);
        if (ci.owner_id) owners[ci.owner_id] = true;
        values.forEach(function (v) { apps[v] = true; });
        if (ci.op_value === '1') data.summary.operational++;
        if (flags.length) data.summary.flags++;
        byPlatform[p.platform] = (byPlatform[p.platform] || 0) + 1;
    });

    data.summary.total = data.results.length;
    data.summary.owners = Object.keys(owners).length;
    data.summary.apps = Object.keys(apps).length;
    data.platforms = Object.keys(byPlatform).map(function (k) {
        return { key: k, label: PLATFORMS[k].label, css: PLATFORMS[k].css, source: PLATFORMS[k].source, order: PLATFORMS[k].order, count: byPlatform[k] };
    }).sort(function (a, b) { return a.order - b.order; });

    // =====================================================================

    function findTaggedCis(addFilter) {
        var out = {};
        var gr = new GlideRecord('cmdb_key_value');
        gr.addQuery('key', 'IN', APP_KEYS.join(','));
        addFilter(gr);
        gr.setLimit(MAX_RESULTS * 3);
        gr.query();
        while (gr.next()) {
            var ci = gr.getValue('configuration_item');
            if (ci) out[ci] = true;
        }
        return out;
    }

    function loadAllTags(ids) {
        var out = {};
        var lowerKeys = APP_KEYS.map(function (k) { return k.toLowerCase(); });
        for (var i = 0; i < ids.length; i += CHUNK) {
            var gr = new GlideRecord('cmdb_key_value');
            gr.addQuery('configuration_item', 'IN', ids.slice(i, i + CHUNK).join(','));
            gr.orderBy('key');
            gr.setLimit(CHUNK * 50);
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
    }

    function loadCis(ids) {
        var out = [];
        for (var i = 0; i < ids.length; i += CHUNK) {
            var gr = new GlideRecord('cmdb_ci');
            gr.addQuery('sys_id', 'IN', ids.slice(i, i + CHUNK).join(','));
            gr.orderBy('name');
            gr.setLimit(CHUNK);
            gr.query();
            while (gr.next()) {
                out.push({
                    sys_id: gr.getUniqueValue(),
                    name: gr.getValue('name') || '(no name)',
                    cls: gr.getValue('sys_class_name'),
                    cls_label: gr.getDisplayValue('sys_class_name'),
                    install_status: gr.getDisplayValue('install_status'),
                    operational_status: gr.getDisplayValue('operational_status'),
                    op_value: gr.getValue('operational_status') || '',
                    last_discovered: gr.getDisplayValue('last_discovered'),
                    last_discovered_sort: gr.getValue('last_discovered') || '',
                    owner: gr.getDisplayValue(OWNER_FIELD),
                    owner_id: gr.getValue(OWNER_FIELD) || ''
                });
            }
        }
        return out;
    }

    function isK8s(cls) {
        return (cls || '').indexOf('cmdb_ci_kubernetes') === 0;
    }

    function anchorPlatform(cls, wantK8s) {
        if (wantK8s) return cls === K8S_CLUSTER ? 'K8S' : null;
        return CLOUD_ANCHORS[cls] || null;
    }

    function classFallback(cls) {
        cls = (cls || '').toLowerCase();
        if (isK8s(cls) || cls.indexOf('openshift') > -1) return 'K8S';
        if (cls.indexOf('aws') > -1 || cls.indexOf('amazon') > -1) return 'AWS';
        if (cls.indexOf('gcp') > -1 || cls.indexOf('google') > -1) return 'GCP';
        if (cls.indexOf('azure') > -1) return 'AZURE';
        return 'OTHER';
    }

    function resolvePlatforms(list) {
        var result = {};      // ci -> {platform, anchor}
        var wantK8s = {};     // ci -> boolean
        var frontier = {};    // node -> [origin ci]
        var seen = {};

        list.forEach(function (ci) {
            wantK8s[ci.sys_id] = isK8s(ci.cls);
            var self = anchorPlatform(ci.cls, wantK8s[ci.sys_id]);
            if (self) {
                result[ci.sys_id] = { platform: self, anchor: ci.sys_id };
            } else {
                frontier[ci.sys_id] = [ci.sys_id];
                seen[ci.sys_id] = true;
            }
        });

        for (var hop = 0; hop < MAX_HOPS; hop++) {
            var nodes = Object.keys(frontier);
            if (!nodes.length) break;
            var next = {};
            var nextCount = 0;
            for (var i = 0; i < nodes.length; i += CHUNK) {
                var part = nodes.slice(i, i + CHUNK).join(',');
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
                            var p = anchorPlatform(toCls, wantK8s[origin]);
                            if (p) {
                                result[origin] = { platform: p, anchor: to };
                            } else if (!seen[to] && nextCount < 5000) {
                                (next[to] = next[to] || []).push(origin);
                                nextCount++;
                            }
                        });
                    }
                });
            }
            for (var n in next) seen[n] = true;
            // drop origins already resolved
            frontier = {};
            for (var node in next) {
                var open = next[node].filter(function (o) { return !result[o]; });
                if (open.length) frontier[node] = open;
            }
        }

        // anchor names / regions
        var anchorIds = {};
        for (var r in result) anchorIds[result[r].anchor] = true;
        var anchorInfo = anchorDetails(Object.keys(anchorIds));

        var out = {};
        list.forEach(function (ci) {
            var hit = result[ci.sys_id];
            if (hit) {
                out[ci.sys_id] = { platform: hit.platform, region: anchorInfo[hit.anchor] || '' };
            } else {
                out[ci.sys_id] = { platform: classFallback(ci.cls), region: '' };
            }
        });
        return out;
    }

    function anchorDetails(ids) {
        var out = {};
        for (var i = 0; i < ids.length; i += CHUNK) {
            var part = ids.slice(i, i + CHUNK).join(',');
            var gr = new GlideRecord('cmdb_ci');
            gr.addQuery('sys_id', 'IN', part);
            gr.setLimit(CHUNK);
            gr.query();
            while (gr.next()) out[gr.getUniqueValue()] = gr.getValue('name') || '';
            // logical datacenters carry the cloud region
            var dc = new GlideRecord('cmdb_ci_logical_datacenter');
            dc.addQuery('sys_id', 'IN', part);
            dc.setLimit(CHUNK);
            dc.query();
            while (dc.next()) {
                var region = dc.getValue('region');
                if (region) out[dc.getUniqueValue()] = region;
            }
        }
        return out;
    }

    function findBusinessApp(q) {
        if (!APP_FIELD_OK) return null;
        var gr = new GlideRecord('cmdb_ci_business_app');
        gr.addQuery('u_application_id', q);
        gr.setLimit(1);
        gr.query();
        if (!gr.next()) {
            gr = new GlideRecord('cmdb_ci_business_app');
            gr.addQuery('name', q);
            gr.setLimit(1);
            gr.query();
            if (!gr.next()) return null;
        }
        return {
            sys_id: gr.getUniqueValue(),
            app_id: gr.getValue('u_application_id') || q,
            name: gr.getValue('name'),
            owner: gr.getDisplayValue('owned_by'),
            managed_by: gr.getDisplayValue('managed_by')
        };
    }

    function businessAppNames(values) {
        var out = {};
        if (!values.length || !APP_FIELD_OK) return out;
        var gr = new GlideRecord('cmdb_ci_business_app');
        gr.addQuery('u_application_id', 'IN', values.join(','));
        gr.setLimit(1000);
        gr.query();
        while (gr.next()) out[norm(gr.getValue('u_application_id'))] = gr.getValue('name');
        return out;
    }

    function suggestApps(term) {
        term = trim(term);
        var out = [];
        if (term.length < 2 || !APP_FIELD_OK) return out;
        var gr = new GlideRecord('cmdb_ci_business_app');
        gr.addQuery('u_application_id', 'STARTSWITH', term).addOrCondition('name', 'CONTAINS', term);
        gr.addNotNullQuery('u_application_id');
        gr.orderBy('u_application_id');
        gr.setLimit(10);
        gr.query();
        while (gr.next()) out.push({ app_id: gr.getValue('u_application_id'), name: gr.getValue('name') });
        return out;
    }

    function getUser(id) {
        var gr = new GlideRecord('sys_user');
        if (!id || !gr.get(id)) return null;
        return { sys_id: gr.getUniqueValue(), name: gr.getValue('name'), title: gr.getValue('title') || '' };
    }

    function getTeam(managerSysId, includeIndirect) {
        var out = [];
        var seenUsers = {};
        seenUsers[managerSysId] = true;
        var level = [managerSysId];
        for (var depth = 1; depth <= MAX_TEAM_DEPTH && level.length; depth++) {
            var next = [];
            for (var i = 0; i < level.length; i += CHUNK) {
                var gr = new GlideRecord('sys_user');
                gr.addQuery('manager', 'IN', level.slice(i, i + CHUNK).join(','));
                gr.addActiveQuery();
                gr.orderBy('name');
                gr.setLimit(5000);
                gr.query();
                while (gr.next()) {
                    var id = gr.getUniqueValue();
                    if (seenUsers[id]) continue;
                    seenUsers[id] = true;
                    out.push({ sys_id: id, name: gr.getValue('name'), direct: depth === 1 });
                    next.push(id);
                }
            }
            if (!includeIndirect) break;
            level = next;
        }
        return out;
    }

    function managerChain(userId) {
        var chain = [];
        var guard = {};
        var id = trim(userId);
        while (id && !guard[id] && chain.length < 8) {
            guard[id] = true;
            var gr = new GlideRecord('sys_user');
            if (!gr.get(id)) break;
            chain.push({ sys_id: id, name: gr.getValue('name'), title: gr.getValue('title') || '' });
            id = gr.getValue('manager');
        }
        return chain;
    }

    function splitList(s) {
        return (s + '').split(',').map(trim).filter(function (x) { return !!x; });
    }

    function trim(s) {
        return s === null || s === undefined ? '' : (s + '').replace(/^\s+|\s+$/g, '');
    }

    function norm(s) {
        return trim(s).toUpperCase();
    }
})();
