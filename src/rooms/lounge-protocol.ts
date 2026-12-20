/** What the friends list and the lounge say to each other. */
export interface Friend {
  id: string;
  name: string;
  online: boolean;
  racing: boolean;
}

export type LoungeProtocol =
  // From a player
  | { type: 'add'; code: string }
  | { type: 'meet'; id: string }
  | { type: 'accept'; id: string }
  | { type: 'drop'; id: string }
  | { type: 'invite'; id: string; room: string }
  | { type: 'seek'; room: string }
  | { type: 'busy'; busy: boolean }
  // To a player
  | { type: 'me'; code: string; friends: Friend[]; asks: { id: string; name: string }[] }
  | { type: 'ping'; kind: 'online' | 'invite' | 'seek' | 'ask' | 'friends'; name: string; room: string }
  | { type: 'said'; text: string };
