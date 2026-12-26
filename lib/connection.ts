import type { Person } from './db';

/** 'yes', 'no', or '' when we don't know. */
export type Connection = 'yes' | 'no' | '';

/** A connection date (from the CSV) implies a connection unless told otherwise. */
export const connectionOf = (person?: Person | null): Connection =>
  (person?.connection as Connection | undefined) || (person?.connectedOn ? 'yes' : '');

export const CONNECTION_LABEL = { yes: 'Connection', no: 'Not a connection', '': '' } as const;

export function parseConnection(text: string): Connection {
  const value = text.trim().toLowerCase();
  if (value === 'yes' || value === 'no' || value === '') return value;
  throw new Error('Connection is Yes, No or empty');
}
