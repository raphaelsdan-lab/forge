import type { Muscle } from '../types';

export const MUSCLES: Muscle[] = ['shoulders', 'chest', 'back', 'biceps', 'triceps', 'quads', 'hamstrings', 'abs'];

export const MUSCLE_LABEL: Record<Muscle, string> = {
  shoulders: 'Épaules',
  chest: 'Pectoraux',
  back: 'Dos',
  biceps: 'Biceps',
  triceps: 'Triceps',
  quads: 'Quadriceps',
  hamstrings: 'Ischios',
  abs: 'Abdos',
};

/**
 * Fenêtres biologiques de récupération (heures) : [min, max].
 * Le min s'applique à une stimulation légère, le max à une séance lourde/volumineuse.
 */
export const RECOVERY_WINDOW_H: Record<Muscle, [number, number]> = {
  shoulders: [24, 36],
  biceps: [24, 36],
  triceps: [24, 36],
  abs: [24, 36],
  chest: [48, 72],
  back: [48, 72],
  quads: [72, 96],
  hamstrings: [72, 96],
};
