# Tagged Resources Explorer (ServiceNow Service Portal)

A scoped ServiceNow app, built with the ServiceNow SDK (Fluent), that adds one Service Portal page:

- Search by **Application ID** (or business app name) or by **manager's team** (direct or direct + indirect reports).
- Resources tagged with `app_id`, `AppID` or `application_id` in `cmdb_key_value`, grouped into **AWS, Google Cloud, OpenShift** (and Azure / Other when found).
- Table columns: Name, Resource type, Region / cluster, Install status, Operational status, Last discovered.
- Detail panel with all tags, the matched app, owner and reporting line; tag hygiene flags; CSV export.
- Red Hat / PatternFly styling, scoped to the widget.

## What gets installed

| Record | Name / id |
|---|---|
| Scoped app | `x_2224913_tagres` (Tagged Resources Explorer) |
| Role | `x_2224913_tagres.viewer` |
| Widget | `x_2224913_tagres_tagged_resources` |
| Page | `x_2224913_tagres_resources` (login required, needs the viewer role; admins always see it) |
| Widget dependency | `x_2224913_tagres_redhat_fonts` (Red Hat fonts from Google Fonts) |

The page works in any portal: `https://<instance>.service-now.com/sp?id=x_2224913_tagres_resources`

Deep links:
- `...&app=APP-1001`
- `...&mode=mgr&manager=<sys_user sys_id>` (add `&indirect=false` for direct reports only)

## Deploy

Needs Node.js 20+ and an admin (or app developer) account on the instance.

```bash
npm install
npx now-sdk auth --add https://<instance>.service-now.com --type basic   # or --type oauth
npm run build
npm run deploy
```

Then:
1. Give the `x_2224913_tagres.viewer` role to the people or groups who should use the page.
2. Open `https://<instance>.service-now.com/sp?id=x_2224913_tagres_resources`.
3. Optional: add the page to your portal's menu in Service Portal > Menus.

Deploy to a sub-production instance first. To move it to production later, deploy the same way with a production alias, or publish the app to your app repository.

### Scope name

The scope is `x_2224913_tagres`. ServiceNow normally expects `x_<your company code>_...`
(see system property `glide.appcreator.company.code`). The app installs with this scope, but if
you want your own prefix, change `scope` in `now.config.json` and the `x_2224913_tagres` prefix in
`src/fluent/**` before the first deploy.

## How the data is read (widget server script)

| Need | Source |
|---|---|
| Tagged resources | `cmdb_key_value` where `key IN (app_id, AppID, application_id)`; `configuration_item` -> `cmdb_ci` |
| App name and owner | `cmdb_ci_business_app.u_application_id` = tag value |
| Team | `sys_user.manager`, walked down up to 6 levels |
| Resource owner | `cmdb_ci.owned_by` (widget option `owner_field`) |
| Platform | Nearest related CI through `cmdb_rel_ci` (up to 3 hops): `cmdb_ci_aws_datacenter` = AWS, `cmdb_ci_google_datacenter` = Google Cloud, `cmdb_ci_azure_datacenter` = Azure, `cmdb_ci_kubernetes_cluster` = OpenShift. Kubernetes CIs only look for their cluster. If nothing is found, the class name decides, else "Other / unresolved". |
| Region / cluster | `cmdb_ci_logical_datacenter.region` (or the datacenter name), or the cluster name |

Tag key and value matching is case-insensitive. Flags are raised for a non-standard key, lower-case
values, stray spaces, and a resource with two different application values.

The server script reads with `GlideRecord`, so users only need the viewer role, not `itil` or
`cmdb_read`. Access is controlled by the page role.

### Widget options (Service Portal > Page Designer > instance options)

| Option | Default |
|---|---|
| Application tag keys | `app_id,AppID,application_id` |
| Standard tag key | `app_id` |
| CI owner field | `owned_by` |
| Label for Kubernetes clusters | `OpenShift` |
| Maximum resources per search | `2000` |
| Flag lower-case Application IDs | `true` |

## Project layout

```
src/fluent/
  roles/roles.now.ts
  sp-widget-dependency/redhat-fonts.now.ts
  sp-widget/tagged-resources/
    widget.now.ts  server_script.js  client_script.js  template.html  styles.scss
  sp-page/tagged-resources/page.now.ts
  generated/keys.ts          # record identities, keep under version control
```
