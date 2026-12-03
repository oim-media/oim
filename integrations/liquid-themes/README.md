# OIM banner for Liquid-based storefront themes (proof of concept)

A theme section that shows one `.oim.png` in the store's current language.
Switching the store language switches the banner text; no image per language.

## Try it

1. Create a development store on your hosted e-commerce platform.
2. In the theme code editor, open `sections`, add a new file named `oim-banner.liquid` (type the `.liquid` extension yourself), and paste `sections/oim-banner.liquid`.
3. Upload your `.oim.png` in the platform's media library and copy its link.
4. In the theme editor, add the **OIM banner** section and paste the link.
5. Add a second language in the store's language settings and switch it on the storefront.

The player loads from `cdn.oim.media`. The section passes `localization.language.iso_code`
(`es-MX` becomes `es`) to the player's `lang` attribute.
