import { useEffect, useState } from "react";

// On Android the webview usually shrinks when the keyboard opens; when it pans
// instead, this reports the hidden height so the layout can lift the command bar.
export function useKeyboardInset(): number {
import { useEffect, useState } from "react";

// On Android the webview usually shrinks when the keyboard opens; when it pans
// instead, this reports the hidden height so the layout can lift the command bar.
export function useKeyboardInset(): number {
  const [inset, setInset] = useState(0);

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;

    let frame = 0;
    const measure = () => {
      const hidden = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
      setInset(hidden > 120 ? Math.round(hidden) : 0);
    };
    const onChange = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };

    viewport.addEventListener("resize", onChange);
    viewport.addEventListener("scroll", onChange);
    measure();

    return () => {
      cancelAnimationFrame(frame);
      viewport.removeEventListener("resize", onChange);
      viewport.removeEventListener("scroll", onChange);
    };
  }, []);

  return inset;
}
