import { useCallback, useEffect, useRef, useState } from 'react';
import { BouquetStage } from './bouquet/BouquetStage';
import { generateRandomSeed } from './bouquet/prng';

function getInitialSeed(): number {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('seed');
    if (raw) {
      const parsed = Number.parseInt(raw, 10);
      if (Number.isFinite(parsed) && parsed > 0) {
        return parsed;
      }
    }
  }
  return generateRandomSeed();
}

export default function App() {
  const [seed, setSeed] = useState<number>(() => getInitialSeed());
  const [isDragging, setIsDragging] = useState(false);
  const [webglError, setWebglError] = useState<string | null>(null);

  const [colorsOn, setColorsOn] = useState(true);

  const hostRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<BouquetStage | null>(null);
  const seedRef = useRef<number>(seed);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    try {
      const stage = new BouquetStage(host, seedRef.current, {
        onDragStateChange: setIsDragging,
      });
      stageRef.current = stage;
      setWebglError(null);

      return () => {
        stage.dispose();
        stageRef.current = null;
      };
    } catch {
      setWebglError(
        'WebGL indisponível neste navegador. Ative a aceleração de hardware ou use outro navegador.',
      );
      return undefined;
    }
  }, []);

  const handleNewSeed = useCallback(() => {
    const next = generateRandomSeed(seedRef.current);
    seedRef.current = next;
    setSeed(next);
    stageRef.current?.loadSeed(next, false);
  }, []);

  const toggleColors = () => {
    stageRef.current?.setColorCycle(!colorsOn);
    setColorsOn(!colorsOn);
  };

  return (
    <main className="lily-page">
      <div
        ref={hostRef}
        className="lily-canvas-host"
        data-dragging={isDragging ? 'true' : 'false'}
        aria-label="Buquê de lírios e rosas feito de partículas, com laço. Arraste para girar."
        role="img"
      />

      {webglError && (
        <div className="lily-fallback" role="alert">
          <p>{webglError}</p>
        </div>
      )}

      <header className="lily-chrome">
        <div className="lily-identity">
          <h1 className="lily-title">Buquê de Lírios e Rosas</h1>
          <p className="lily-seed" aria-live="polite">
            Semente #{seed}
          </p>
        </div>

        <div className="lily-actions">
          <button type="button" className="new-seed-button" onClick={toggleColors}>
            {colorsOn ? 'Pausar cores' : 'Mudar cores'}
          </button>
          <button type="button" className="new-seed-button" onClick={handleNewSeed}>
            Novo buquê
          </button>
        </div>
      </header>
    </main>
  );
}
