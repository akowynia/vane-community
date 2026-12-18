import path from 'path';
import fs from 'fs';

export const getFileDetails = (fileId: string) => {
  const safeFileId = path.basename(fileId);
  const fileName = safeFileId + '-extracted.json';

  const candidates = [
    process.env.UPLOADS_DIR ? path.resolve(process.env.UPLOADS_DIR) : null,
    path.join(
      path.resolve(process.env.DATA_DIR || path.join(process.cwd(), 'data')),
      'uploads',
    ),
    path.join(process.cwd(), 'uploads'),
  ].filter((dir): dir is string => Boolean(dir));

  const resolvedPath =
    candidates
      .map((dir) => path.join(dir, fileName))
      .find((candidate) => fs.existsSync(candidate)) ||
    path.join(candidates[0], fileName);

  const parsedFile = JSON.parse(fs.readFileSync(resolvedPath, 'utf8'));

  return {
    name: parsedFile.title,
    fileId: safeFileId,
  };
};
