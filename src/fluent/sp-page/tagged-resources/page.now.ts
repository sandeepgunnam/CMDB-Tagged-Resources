import '@servicenow/sdk/global'
import { SPPage } from '@servicenow/sdk/core'
import { taggedResourcesWidget } from '../../sp-widget/tagged-resources/widget.now'
import { viewerRole } from '../../roles/roles.now'

// Open in any portal: /sp?id=x_2224913_tagres_resources
// Deep links: &app=APP-1001   or   &mode=mgr&manager=<sys_user sys_id>&indirect=false
export const taggedResourcesPage = SPPage({
    pageId: 'x_2224913_tagres_resources',
    title: 'Tagged Resources',
    public: false,
    draft: false,
    roles: [viewerRole],
    dynamicTitleStructure: 'Tagged Resources - ${portal.title}',
    containers: [
        {
            $id: Now.ID['x_2224913_tagres_resources_container'],
            name: 'Tagged resources',
            width: 'container',
            backgroundColor: '#f2f2f2',
            order: 100,
            rows: [
                {
                    $id: Now.ID['x_2224913_tagres_resources_row'],
                    order: 100,
                    columns: [
                        {
                            $id: Now.ID['x_2224913_tagres_resources_col'],
                            size: 12,
                            sizeSm: 12,
                            sizeXs: 12,
                            order: 100,
                            instances: [
                                {
                                    $id: Now.ID['x_2224913_tagres_resources_instance'],
                                    widget: taggedResourcesWidget,
                                    order: 100,
                                    active: true,
                                    widgetParameters:
                                        '{"app_tag_keys":"app_id,AppID,application_id","standard_tag_key":"app_id","owner_field":"owned_by","k8s_platform_label":"OpenShift","max_results":"2000","expect_uppercase_ids":"true"}',
                                },
                            ],
                        },
                    ],
                },
            ],
        },
    ],
})
