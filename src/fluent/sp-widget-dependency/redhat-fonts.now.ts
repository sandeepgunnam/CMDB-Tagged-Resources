import '@servicenow/sdk/global'
import { CssInclude, SPWidgetDependency } from '@servicenow/sdk/core'

// Red Hat Display, Text and Mono from Google Fonts. If the instance blocks this host,
// the widget falls back to Helvetica/Arial with no other change.
const redHatFonts = CssInclude({
    $id: Now.ID['x_2224913_tagres_redhat_fonts_css'],
    name: 'x_2224913_tagres Red Hat fonts',
    url: 'https://fonts.googleapis.com/css2?family=Red+Hat+Display:wght@500;700&family=Red+Hat+Text:wght@400;500;600&family=Red+Hat+Mono&display=swap',
})

export const redHatFontsDependency = SPWidgetDependency({
    $id: Now.ID['x_2224913_tagres_redhat_fonts'],
    name: 'x_2224913_tagres_redhat_fonts',
    cssIncludes: [{ order: 100, include: redHatFonts }],
})
