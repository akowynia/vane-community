import { NextRequest, NextResponse } from 'next/server';
import ModelRegistry from '@/lib/models/registry';
import UploadManager from '@/lib/uploads/manager';
import configManager from '@/lib/config';
import {
  resolveRequestUser,
  canAccessProvider,
  canAccessModel,
} from '@/lib/security/rbac';

export async function POST(req: Request) {
  try {
    const user = await resolveRequestUser(req as NextRequest);
    const instanceMode = configManager.getConfig('instanceMode', 'single');
    if (instanceMode === 'multi' && !user) {
      return NextResponse.json(
        { message: 'Authentication required.' },
        { status: 401 },
      );
    }

    const formData = await req.formData();

    const files = formData.getAll('files') as File[];
    const embeddingModel = formData.get('embedding_model_key') as string;
    const embeddingModelProvider = formData.get('embedding_model_provider_id') as string;

    if (!embeddingModel || !embeddingModelProvider) {
      return NextResponse.json(
        { message: 'Missing embedding model or provider' },
        { status: 400 },
      );
    }

    if (user && user.role !== 'admin') {
      if (!canAccessProvider(user, embeddingModelProvider)) {
        return NextResponse.json(
          { message: 'You do not have permission to use this AI provider.' },
          { status: 403 },
        );
      }
      if (!canAccessModel(user, embeddingModel)) {
        return NextResponse.json(
          { message: 'You do not have permission to use this AI model.' },
          { status: 403 },
        );
      }
    }

    const registry = new ModelRegistry();

    const model = await registry.loadEmbeddingModel(embeddingModelProvider, embeddingModel);
    
    const uploadManager = new UploadManager({
      embeddingModel: model,
    })

    const processedFiles = await uploadManager.processFiles(files);

    return NextResponse.json({
      files: processedFiles,
    });
  } catch (error) {
    console.error('Error uploading file:', error);
    return NextResponse.json(
      { message: 'An error has occurred.' },
      { status: 500 },
    );
  }
}
