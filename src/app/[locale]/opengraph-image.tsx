import { ImageResponse } from 'next/og';

export const alt = 'HyloDirect — Local market, direct to home';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default async function OpenGraphImage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const tagline =
    locale === 'kn'
      ? 'ನಿಮ್ಮ ಪಟ್ಟಣದ ನೆರೆಹೊರೆಯ ಅಂಗಡಿಗಳಿಂದ ಖರೀದಿಸಿ'
      : 'Shop trusted neighborhood stores near you';

  return new ImageResponse(
    (
      <div
        style={{
          display: 'flex',
          width: '100%',
          height: '100%',
          alignItems: 'center',
          justifyContent: 'center',
          background:
            'linear-gradient(135deg, #14295F 0%, #1E3A8A 42%, #2563EB 72%, #10B981 100%)',
          color: '#FFFFFF',
          fontFamily: 'sans-serif',
        }}
      >
        <div
          style={{
            display: 'flex',
            width: 1020,
            height: 470,
            flexDirection: 'column',
            justifyContent: 'center',
            border: '2px solid rgba(255,255,255,0.28)',
            borderRadius: 40,
            padding: '56px 72px',
            background: 'rgba(255,255,255,0.08)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'baseline', fontSize: 84, fontWeight: 800 }}>
            <span>Hylo</span>
            <span style={{ color: '#F59E0B' }}>Direct</span>
          </div>
          <div style={{ marginTop: 24, fontSize: 38, fontWeight: 600, lineHeight: 1.3 }}>
            {tagline}
          </div>
          <div
            style={{
              display: 'flex',
              marginTop: 30,
              fontSize: 26,
              fontWeight: 700,
              color: '#FDE68A',
            }}
          >
            Local Stores · India
          </div>
        </div>
      </div>
    ),
    size,
  );
}
