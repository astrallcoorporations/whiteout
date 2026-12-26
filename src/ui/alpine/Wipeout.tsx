import { at } from '../bits';

/** You are down. The game picks you up again by itself; any key makes it hurry. So nothing here takes the keyboard. */
export function Wipeout({ hint }: { hint: boolean }) {
  return (
    <div className="wipeout" role="status">
      <h2 className="in">Wipeout</h2>
      {hint && (
        <p className="in" style={at(5)}>
          <kbd>Space</kbd> Get up
        </p>
      )}
    </div>
  );
}
