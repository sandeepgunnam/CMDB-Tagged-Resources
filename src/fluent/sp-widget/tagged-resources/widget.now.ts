import '@servicenow/sdk/global'
import { SPWidget } from '@servicenow/sdk/core'
import { redHatFontsDependency } from '../../sp-widget-dependency/redhat-fonts.now'

export const taggedResourcesWidget = SPWidget({
    $id: Now.ID['x_2224913_tagres_tagged_resources'],
    id: 'x_2224913_tagres_tagged_resources',
    name: 'Tagged Resources Explorer',
    description: 'Lists CMDB resources tagged with an Application ID (cmdb_key_value), grouped by hosting platform, with search by Application ID or by manager team.',
    htmlTemplate: Now.include('./template.html'),
    clientScript: Now.include('./client_script.js'),
    serverScript: Now.include('./server_script.js'),
    customCss: Now.include('./styles.scss'),
    dependencies: [redHatFontsDependency],
    hasPreview: false,
    optionSchema: [
        {
            name: 'app_tag_keys',
            label: 'Application tag keys (comma separated)',
            type: 'string',
            section: 'Data',
            defaultValue: 'app_id,AppID,application_id',
        },
        {
            name: 'standard_tag_key',
            label: 'Standard tag key (others are flagged)',
            type: 'string',
            section: 'Data',
            defaultValue: 'app_id',
        },
        {
            name: 'owner_field',
            label: 'CI owner field',
            type: 'string',
            section: 'Data',
            defaultValue: 'owned_by',
        },
        {
            name: 'k8s_platform_label',
            label: 'Label for Kubernetes clusters',
            type: 'string',
            section: 'Presentation',
            defaultValue: 'OpenShift',
        },
        {
            name: 'max_results',
            label: 'Maximum resources per search',
            type: 'integer',
            section: 'Data',
            defaultValue: 2000,
        },
        {
            name: 'expect_uppercase_ids',
            label: 'Flag lower-case Application IDs',
            type: 'boolean',
            section: 'Behavior',
            defaultValue: 'true',
        },
    ],
})
