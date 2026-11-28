# Fonts for the branded graphics

`Geist-400.ttf` and `Geist-700.ttf` are Geist Regular and Bold from the `geist` npm package (v1.9.2, by Vercel and basement.studio), licensed under the SIL Open Font License 1.1 (`OFL.txt`).

Modified: the OpenType layout tables (GSUB, GPOS, GDEF) were removed with fontTools so the server renderer (satori, via `next/og`) measures words the same way it draws them. With those tables, long words got a visible gap after them.

    pyftsubset Geist-Bold.ttf --glyphs='*' --unicodes='*' --layout-features='' --drop-tables+=GSUB,GPOS,GDEF --name-IDs='*' --name-legacy --name-languages='*' --notdef-outline --output-file=Geist-700.ttf
