import axios from 'axios';
import FormData from 'form-data';
import fs from 'fs';
import path from 'path';
import { env } from '../config/env';
import { ApiError } from '../utils/apiError';
import { SeverityAssessment } from './triageService';

export interface DetectionResult {
  category: string;
  confidence: number;
  bbox: {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  };
  model: string;
}

export interface PredictResponse {
  severity?: SeverityAssessment;
  generatedDescription?: string | null;
  modelsUsed?: string[];
  warnings?: string[];
  detected: boolean;
  message?: string;
  detections: DetectionResult[];
}

export const detectCivicIssue = async (filePath: string, category = 'auto'): Promise<PredictResponse> => {
  try {
    const formData = new FormData();
    const filename = path.basename(filePath) || 'civic_issue.jpg';
    formData.append('category', category);
    formData.append('image', fs.createReadStream(filePath), {
      filename,
      contentType: 'image/jpeg',
    });

    const response = await axios.post<PredictResponse>(
      `${env.AI_SERVICE_URL}/predict`,
      formData,
      {
        headers: {
          ...formData.getHeaders(),
        },
        timeout: 45000, // Allow CPU-based inference across the four models on Render.
      }
    );

    return response.data;
  } catch (error: any) {
    if (error.response) {
      const status = error.response.status;
      const data = error.response.data;
      if (status === 503 && typeof data.detail === 'string' && data.detail.startsWith('No compatible trained model')) {
        throw new ApiError(503, `No compatible trained model is available for ${category.replace(/_/g, ' ')}. Select another category or enter the report manually.`, [], true);
      }
      throw new ApiError(
        status,
        data.detail || data.message || 'AI service prediction error.'
      );
    } else if (error.code === 'ECONNREFUSED' || error.code === 'ETIMEDOUT') {
      throw new ApiError(
        503,
        'AI Computer Vision service is currently unavailable. Please ensure python AI microservice is running.', [], true
      );
    }
    throw new ApiError(500, `AI Service error: ${error.message}`);
  }
};

export const getDetectionModels = async () => {
  try {
    const response = await axios.get(`${env.AI_SERVICE_URL}/health`, { timeout: 5000 });
    return { available: Boolean(response.data.modelConfigured), models: response.data.models || [] };
  } catch { return { available: false, models: [], message: 'Model availability could not be checked. You can still enter a report manually.' }; }
};

export interface ImageComparisonResult {
  method: string;
  validated: boolean;
  changeLevel: 'low' | 'moderate' | 'high';
  changeScore: number;
  changedRegionPercent: number;
  meanLuminanceDiff: number;
  colorSimilarity: number;
  summary: string;
  disclaimer: string;
  comparedAt: Date;
}

const fetchImageBytes = async (urlOrPath: string): Promise<Buffer | null> => {
  try {
    if (!urlOrPath) return null;
    if (/^https?:\/\//i.test(urlOrPath)) {
      const response = await axios.get<ArrayBuffer>(urlOrPath, { responseType: 'arraybuffer', timeout: 10000, maxContentLength: 10 * 1024 * 1024 });
      return Buffer.from(response.data);
    }
    const safeLocal = path.resolve(__dirname, '../../uploads', path.basename(urlOrPath));
    if (fs.existsSync(safeLocal)) return fs.readFileSync(safeLocal);
    return null;
  } catch {
    return null;
  }
};

export const compareRepairImages = async (beforeUrl: string, afterFilePath: string): Promise<ImageComparisonResult | null> => {
  try {
    const beforeBuffer = await fetchImageBytes(beforeUrl);
    if (!beforeBuffer || !fs.existsSync(afterFilePath)) return null;
    const formData = new FormData();
    formData.append('before', beforeBuffer, { filename: 'before.jpg', contentType: 'image/jpeg' });
    formData.append('after', fs.createReadStream(afterFilePath), { filename: path.basename(afterFilePath), contentType: 'image/jpeg' });
    const response = await axios.post(`${env.AI_SERVICE_URL}/compare-images`, formData, {
      headers: { ...formData.getHeaders() },
      timeout: 15000,
    });
    const d = response.data;
    if (!d || typeof d.changeScore !== 'number') return null;
    return {
      method: String(d.method || 'visual-diff-v1'),
      validated: false,
      changeLevel: d.changeLevel === 'high' || d.changeLevel === 'moderate' ? d.changeLevel : 'low',
      changeScore: Math.max(0, Math.min(1, d.changeScore)),
      changedRegionPercent: Math.max(0, Math.min(100, Number(d.changedRegionPercent) || 0)),
      meanLuminanceDiff: Math.max(0, Number(d.meanLuminanceDiff) || 0),
      colorSimilarity: Math.max(-1, Math.min(1, Number(d.colorSimilarity) || 0)),
      summary: String(d.summary || ''),
      disclaimer: String(d.disclaimer || 'Visual difference alone does not prove repair completion.'),
      comparedAt: new Date(),
    };
  } catch {
    return null;
  }
};
