import { test } from 'node:test'
import assert from 'node:assert/strict'
import { detectLogoType, cleanLogoName, MAX_LOGO_BYTES } from '../lib/logo.js'

const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13])
const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16])
const webp = Buffer.concat([Buffer.from('RIFF'), Buffer.from([0, 0, 0, 0]), Buffer.from('WEBPVP8 ')])
const svg = (s) => Buffer.from(s, 'utf8')

test('logo type comes from the bytes', () => {
  assert.equal(detectLogoType(png), 'image/png')
  assert.equal(detectLogoType(jpg), 'image/jpeg')
  assert.equal(detectLogoType(webp), 'image/webp')
  assert.equal(detectLogoType(svg('<svg xmlns="http://www.w3.org/2000/svg"><circle r="4"/></svg>')), 'image/svg+xml')
  assert.equal(detectLogoType(svg('\uFEFF<?xml version="1.0"?>\n<!-- made by hand -->\n<svg viewBox="0 0 1 1"><use href="#a"/></svg>')), 'image/svg+xml')
})

test('logo: refuses other files, empty and too large', () => {
  assert.throws(() => detectLogoType(Buffer.from('GIF89a....')), /PNG, JPG, WebP or SVG/)
  assert.throws(() => detectLogoType(Buffer.from('<html><svg></svg></html>')), /PNG, JPG, WebP or SVG/)
  assert.throws(() => detectLogoType(Buffer.alloc(0)), /Choose a logo/)
  assert.throws(() => detectLogoType(Buffer.concat([png, Buffer.alloc(MAX_LOGO_BYTES)])), /larger than 1 MB/)
})

test('logo: refuses SVG with scripts or outside links', () => {
  const bad = [
    '<svg><script>alert(1)</script></svg>',
    '<svg onload="alert(1)"></svg>',
    '<svg><a href="javascript:alert(1)"><text>x</text></a></svg>',
    '<svg><image href="https://example.com/x.png"/></svg>',
    '<svg><image xlink:href="file:///etc/passwd"/></svg>',
    '<svg><foreignObject><div/></foreignObject></svg>',
    '<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY x SYSTEM "file:///x">]><svg>&x;</svg>',
    '<svg><style>@import url(https://example.com/a.css);</style></svg>',
    '<svg><rect style="fill:url(https://example.com/a)"/></svg>'
  ]
  for (const s of bad) assert.throws(() => detectLogoType(svg(s)), undefined, s)
})

test('logo file names are cleaned', () => {
  assert.equal(cleanLogoName('C:\\fakepath\\Acme Logo.png'), 'Acme Logo.png')
  assert.equal(cleanLogoName('../../etc/pass<wd>.svg'), 'pass_wd_.svg')
  assert.equal(cleanLogoName(encodeURIComponent('logo été.png')), 'logo été.png')
  assert.equal(cleanLogoName(''), 'logo')
})
