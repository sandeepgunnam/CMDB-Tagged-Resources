import '@servicenow/sdk/global'
import { ScriptInclude } from '@servicenow/sdk/core'

// Server side of the Tagged Resources UI Page (called with GlideAjax).
// Checks the x_2224913_tagres.viewer role itself, so only viewers and admins get data.
ScriptInclude({
    $id: Now.ID['x_2224913_tagres_tagged_resources_ajax'],
    name: 'TaggedResourcesAjax',
    script: Now.include('./tagged-resources-ajax.js'),
    description: 'Searches resources tagged with an Application ID (or owned by a manager\'s team) for the Tagged Resources UI Page.',
    clientCallable: true,
    accessibleFrom: 'package_private',
})
