// The latest value of something, readable from a callback that runs later
// (e.g. an Undo clicked seconds after the action), without re-subscribing.

import { useEffect, useRef } from "react";

export function useLatest<T>(value: T) {
  const ref = useRef(value);
  useEffect(() => {
    ref.current = value;
  });
  return ref;
}
