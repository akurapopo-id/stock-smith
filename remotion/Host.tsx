import React, { useMemo } from 'react';
import * as R from 'remotion';
import * as noise from '@remotion/noise';

export type HostProps = {
  /** Kode Claude yang sudah ditranspile (JSX → React.createElement) oleh server. */
  code: string;
  width: number;
  height: number;
  durationInFrames: number;
};

/**
 * Menjalankan komponen buatan Claude. `code` berisi fungsi `__make(React, R, noise)`
 * yang mengembalikan komponen Scene (lihat src/lib/render-remotion.ts).
 */
export const Host: React.FC<HostProps> = ({ code }) => {
  const Scene = useMemo(() => {
    // eslint-disable-next-line no-new-func
    const make = new Function(`${code}\nreturn __make;`)() as (r: typeof React, rem: typeof R, n: typeof noise) => React.FC;
    return make(React, R, noise);
  }, [code]);
  return <Scene />;
};
