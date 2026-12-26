/** The project's name without characters that some devices refuse in file names. */
export const fileName = (project: string, extension: string): string =>
  `${project.replace(/[^\p{L}\p{M}\p{N} _-]/gu, '').trim() || 'VYRO Studio'}.${extension}`;
