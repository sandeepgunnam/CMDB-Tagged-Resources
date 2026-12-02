import '@servicenow/sdk/global'
import { Role } from '@servicenow/sdk/core'

// Grants access to the Tagged Resources page. The widget reads CMDB, tag and user
// data on the server, so viewers do not also need itil or cmdb_read.
export const viewerRole = Role({
    name: 'x_2224913_tagres.viewer',
    description: 'Can open the Tagged Resources portal page and see resources tagged with an Application ID.',
})
