// Authored, redistributable fixtures; no downloaded books or user data.
export function bookFiles(version, prefixed = false) {
	const p = prefixed ? 'opf:' : ''
	const ns = prefixed ? 'xmlns:opf' : 'xmlns'
	const files = {
		mimetype: 'application/epub+zip',
		'META-INF/container.xml': `<?xml version="1.0"?><container xmlns="urn:oasis:names:tc:opendocument:xmlns:container" version="1.0"><rootfiles><rootfile full-path="OPS/package.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`,
		'OPS/package.opf': `<?xml version="1.0"?><${p}package ${ns}="http://www.idpf.org/2007/opf" version="${version}.0" unique-identifier="uid"><${p}metadata xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:other="urn:other"><dc:identifier id="uid">urn:comparison:${version}</dc:identifier><other:title>Wrong namespace</other:title><dc:title>Comparison &amp; Café</dc:title><dc:language>en</dc:language><dc:creator>Fixture Author</dc:creator><${p}meta property="dcterms:modified">2026-12-01T00:00:00Z</${p}meta></${p}metadata><${p}manifest><${p}item id="one" href="Text/one.xhtml" media-type="application/xhtml+xml"/><${p}item id="two" href="Text/two.xhtml" media-type="application/xhtml+xml"/><${p}item id="pic" href="Images/pixel.bin" media-type="image/png"/><${p}item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><${p}item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/></${p}manifest><${p}spine toc="ncx"><${p}itemref idref="two"/><${p}itemref idref="one"/></${p}spine></${p}package>`,
		'OPS/nav.xhtml': `<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>Contents</title></head><body><nav epub:type="toc"><ol><li><a href="Text/two.xhtml#café">Second first</a><ol><li><a href="Text/one.xhtml#start">First second</a></li></ol></li></ol></nav></body></html>`,
		'OPS/toc.ncx': `<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1"><head/><docTitle><text>Comparison</text></docTitle><navMap><navPoint id="n1" playOrder="1"><navLabel><text>Second first</text></navLabel><content src="Text/two.xhtml#café"/><navPoint id="n2" playOrder="2"><navLabel><text>First second</text></navLabel><content src="Text/one.xhtml#start"/></navPoint></navPoint></navMap></ncx>`,
		'OPS/Text/one.xhtml': `<html xmlns="http://www.w3.org/1999/xhtml"><head><title>One</title></head><body><h1 id="start">First</h1><p>Hello 😀 &amp; café.</p><a href="two.xhtml#café">Next</a><img src="../Images/pixel.bin" alt="pixel"/></body></html>`,
		'OPS/Text/two.xhtml': `<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Two</title></head><body><h1 id="café">Second</h1><p>Reading order is from the spine.</p></body></html>`,
		'OPS/Images/pixel.bin': new Uint8Array([137, 80, 78, 71])
	}
	if (version === 2) {
		files['OPS/package.opf'] = files['OPS/package.opf']
			.replace(
				`<${p}item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>`,
				''
			)
			.replace(`<${p}meta property="dcterms:modified">2026-12-01T00:00:00Z</${p}meta>`, '')
		delete files['OPS/nav.xhtml']
	}
	return files
}

export const hostileHtml = `<h1 id="location">Hello 😀 &amp; café</h1><p>Keep <em>this</em>.</p><script>bad()</script><img src="javascript:bad()" onerror="bad()"><a href="javascript:bad()">Bad link</a><a href="#location">Local</a><form id="attributes"><input name="__proto__"></form><iframe srcdoc="bad"></iframe><svg><a href="javascript:bad()">svg</a></svg><style>p{background:url(https://invalid.example/track)}</style>`

export const xmlNamespaces = `<opf:package xmlns:opf="http://www.idpf.org/2007/opf"><opf:metadata xmlns:x="http://purl.org/dc/elements/1.1/" xmlns:dc="urn:wrong"><dc:title>Wrong</dc:title><x:title>Right 😀</x:title></opf:metadata></opf:package>`
