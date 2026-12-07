import { describe, expect, it } from 'bun:test';
import { type Selection, getGuide } from '@/lib/pwa/guides';
import { withIntl } from '@/lib/testing/with-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  DetectedToggle,
  GuideBody,
  SelectionPickers,
} from './install-guide-parts';

const noop = () => {};
const iphoneSafari: Selection = {
  device: 'apple',
  browser: 'safari',
  iosVersion: '26',
};

describe('DetectedToggle', () => {
  it('names what was detected', () => {
    const markup = renderToStaticMarkup(
      withIntl(
        <DetectedToggle
          selection={iphoneSafari}
          open={false}
          onToggle={noop}
        />,
      ),
    );
    expect(markup).toContain('Erkannt:');
    expect(markup).toContain('iPhone · Safari · iOS 26');
  });

  it('names the computer by its system and leaves out the iOS version', () => {
    const markup = renderToStaticMarkup(
      withIntl(
        <DetectedToggle
          selection={{
            device: 'computer',
            browser: 'firefox',
            iosVersion: '26',
            desktopOs: 'windows',
          }}
          open={false}
          onToggle={noop}
        />,
      ),
    );
    expect(markup).toContain('Windows · Firefox');
    expect(markup).not.toContain('iOS');
  });
});

describe('SelectionPickers', () => {
  it('asks the iOS version, with pictures, only for Safari on Apple', () => {
    const safari = renderToStaticMarkup(
      withIntl(<SelectionPickers selection={iphoneSafari} onChange={noop} />),
    );
    expect(safari).toContain('iOS-Version');
    expect(safari).toContain('Menü links neben der Adressleiste');
    const chrome = renderToStaticMarkup(
      withIntl(
        <SelectionPickers
          selection={{ ...iphoneSafari, browser: 'chrome' }}
          onChange={noop}
        />,
      ),
    );
    expect(chrome).not.toContain('iOS-Version');
    expect(chrome).not.toContain('Samsung Internet');
  });
});

describe('GuideBody', () => {
  const render = (selection: Selection, afterOneTap = false) =>
    renderToStaticMarkup(
      withIntl(
        <GuideBody
          guide={getGuide(selection)}
          afterOneTap={afterOneTap}
          onSwitch={noop}
        />,
      ),
    );

  it('numbers the steps and names the browser’s own labels, in German', () => {
    const markup = render(iphoneSafari);
    expect(markup).toContain('Tippe auf <b class="font-semibold">Teilen</b>.');
    expect(markup).toContain('Zum Home-Bildschirm');
    expect(markup).toContain('Schritt 5');
    // The drawings carry the same German labels.
    expect(markup).toContain('>Als Web-App öffnen</text>');
    expect(markup).toContain('Deine Chats aus dem Browser');
  });

  it('draws in English on the English site', () => {
    const markup = renderToStaticMarkup(
      withIntl(
        <GuideBody
          guide={getGuide(iphoneSafari)}
          afterOneTap={false}
          onSwitch={noop}
        />,
        'en',
      ),
    );
    expect(markup).toContain('>Open as Web App</text>');
  });

  it('sends in-app readers to Safari', () => {
    const markup = render({ ...iphoneSafari, browser: 'inApp' });
    expect(markup).toContain('Öffne wahl.chat in Safari');
    expect(markup).toContain('Weiter mit Safari');
    expect(markup).toContain('In externem Browser öffnen');
  });

  it('offers a copied link where the browser cannot install', () => {
    const markup = render({
      device: 'computer',
      browser: 'firefox',
      iosVersion: '26',
      desktopOs: 'linux',
    });
    expect(markup).toContain('kann keine Apps installieren');
    expect(markup).toContain('Link kopieren');
    expect(markup).not.toContain('<ol');
  });

  it('heads the steps as the alternative under the one-tap button', () => {
    const chrome: Selection = {
      device: 'computer',
      browser: 'chrome',
      iosVersion: '26',
      desktopOs: 'macos',
    };
    expect(render(chrome, true)).toContain('Oder übers Menü:');
    expect(render(chrome, false)).not.toContain('Oder übers Menü:');
    expect(render(chrome)).toContain('Seite als App installieren');
  });

  it('gives each drawing its own clip path', () => {
    const markup = render(iphoneSafari);
    const ids = [...markup.matchAll(/<clipPath id="([^"]+)"/g)].map(
      (m) => m[1],
    );
    expect(ids.length).toBeGreaterThan(1);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
