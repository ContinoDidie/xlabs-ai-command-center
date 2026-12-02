XLABS AI COMMAND CENTER 4.0 — MODULOS REVISADOS

Archivos: core.js, design.html, marketing.html, automation.html, bi.html.
El archivo Business Intelligence debe llamarse bi.html porque ese es el href del menú CORE.

Proyectos estratégicos: Xinergy Labs, BestDeal Crypto, Arquitectos del Caos e InterCaribbean Entertainment. MiniApp/Shooter queda como producto de Xinergy Labs.

Estado técnico:
- CORE comparte proyecto e idioma entre módulos y pestañas del mismo navegador.
- DESIGN, MARKETING y BI guardan datos localmente por proyecto.
- AUTOMATION solo guarda configuración y registra pruebas locales; no ejecuta procesos ni webhooks.
- CODE y backend no se modifican.
- No hay conexión Supabase implementada en estos archivos. localStorage no sincroniza entre dispositivos ni usuarios.
- Telegram initDataUnsafe solo sirve para mostrar datos; la autenticación debe validarse en servidor con initData firmado.
- Para Supabase/automatizaciones reales se necesita integración backend, autorización y políticas de acceso.
