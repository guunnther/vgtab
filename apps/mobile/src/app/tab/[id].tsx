import { useLocalSearchParams } from 'expo-router';
import React from 'react';
import { TabReaderWorkspace } from '@/components/TabReaderWorkspace';

function safeDecodeParam(value: string | undefined): string {
  if (!value) return '';
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export default function TabReaderScreen() {
  const params = useLocalSearchParams<{ id?: string }>();
  const decodedId = safeDecodeParam(params.id);
  return <TabReaderWorkspace tabId={decodedId} />;
}
