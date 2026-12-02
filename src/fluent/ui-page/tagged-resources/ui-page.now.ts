import '@servicenow/sdk/global'
import { UiPage } from '@servicenow/sdk/core'

// Classic UI version of the Tagged Resources page.
// Open: /x_2224913_tagres_resources.do
// Deep links: ?sysparm_app=APP-001   or   ?sysparm_manager=<sys_user sys_id>&sysparm_indirect=false
UiPage({
    $id: Now.ID['x_2224913_tagres_resources_ui_page'],
    endpoint: 'x_2224913_tagres_resources.do',
    category: 'general',
    description: 'Tagged Resources: search resources by Application ID or manager, grouped by platform.',
    html: Now.include('./page.html'),
    clientScript: Now.include('./client_script.js'),
})
