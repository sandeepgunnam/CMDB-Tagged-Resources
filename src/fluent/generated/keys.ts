import '@servicenow/sdk/global'

declare global {
    namespace Now {
        namespace Internal {
            interface Keys extends KeysRegistry {
                explicit: {
                    bom_json: {
                        table: 'sys_module'
                        id: '0d2c9cde879442bf92051a38cd9811ca'
                    }
                    package_json: {
                        table: 'sys_module'
                        id: '8f77c60198884aaca7c4b39c9aa629d1'
                    }
                    x_2224913_tagres_redhat_fonts: {
                        table: 'sp_dependency'
                        id: '9e2a377a4dd54598961a6b912af5bb0a'
                    }
                    x_2224913_tagres_redhat_fonts_css: {
                        table: 'sp_css_include'
                        id: 'e9033f9d98b5425f8775c97c6c42402f'
                    }
                    x_2224913_tagres_resources_col: {
                        table: 'sp_column'
                        id: 'cae52d4e801c4caf8da19873ac3c0062'
                    }
                    x_2224913_tagres_resources_container: {
                        table: 'sp_container'
                        id: '76e6e7c138e143f59bd5e881dd4def11'
                    }
                    x_2224913_tagres_resources_instance: {
                        table: 'sp_instance'
                        id: 'd62d8b0bd4154989966e286288cf08a0'
                    }
                    x_2224913_tagres_resources_row: {
                        table: 'sp_row'
                        id: '7172a34fb33143f7b3c47730990af747'
                    }
                    x_2224913_tagres_tagged_resources: {
                        table: 'sp_widget'
                        id: '54aaf21aa1974394a78599c4e7b4ea67'
                    }
                    x_2224913_tagres_tagged_resources_ajax: {
                        table: 'sys_script_include'
                        id: '29e4bb715f344f6b85a05fdb00f4cb09'
                    }
                }
                composite: [
                    {
                        table: 'sys_ui_page'
                        id: '26848b40de3b4b81a959fad53c351030'
                        key: {
                            endpoint: 'x_2224913_tagres_resources.do'
                        }
                    },
                    {
                        table: 'sp_page'
                        id: '26f804bfd2704a9292244c955c5f2890'
                        key: {
                            id: 'x_2224913_tagres_resources'
                        }
                    },
                    {
                        table: 'sys_user_role'
                        id: '7cf8230df34e48949729e6a241fef5b3'
                        key: {
                            name: 'x_2224913_tagres.viewer'
                        }
                    },
                    {
                        table: 'm2m_sp_dependency_css_include'
                        id: '90f0aaf1286641c19bcbe2a320ff7035'
                        key: {
                            sp_css_include: 'e9033f9d98b5425f8775c97c6c42402f'
                            sp_dependency: '9e2a377a4dd54598961a6b912af5bb0a'
                        }
                    },
                    {
                        table: 'm2m_sp_widget_dependency'
                        id: '94fbc31f573146df935343b3508baffa'
                        key: {
                            sp_widget: '54aaf21aa1974394a78599c4e7b4ea67'
                            sp_dependency: '9e2a377a4dd54598961a6b912af5bb0a'
                        }
                    },
                ]
            }
        }
    }
}
