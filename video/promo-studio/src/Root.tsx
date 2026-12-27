import React from 'react';
import { Composition } from 'remotion';
import { PromoVideo } from './PromoVideo';
import { ThumbnailCard } from './components/ThumbnailCard';
import { FPS, HEIGHT, TOTAL_FRAMES, WIDTH } from './config/storyboard';

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="YtMusicAuraPromo"
        component={PromoVideo}
        durationInFrames={TOTAL_FRAMES}
        fps={FPS}
        width={WIDTH}
        height={HEIGHT}
      />
      <Composition
        id="YtMusicAuraThumbnail"
        component={ThumbnailCard}
        durationInFrames={1}
        fps={FPS}
        width={WIDTH}
        height={HEIGHT}
      />
    </>
  );
};
