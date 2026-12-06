import fs from 'node:fs';
import {defineConfig} from '@playwright/test';

const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const useChrome = fs.existsSync(chromePath);
const useEdge = fs.existsSync(edgePath);

export default defineConfig({
  testDir: './e2e',
  timeout: 45000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:4173',
    headless: true,
    viewport: {width: 1360, height: 860},
    ...(useChrome ? {channel: 'chrome'} : useEdge ? {channel: 'msedge'} : {})
  }
});
