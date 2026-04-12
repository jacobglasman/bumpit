import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { ArrowBigUp } from "lucide-react";

const BUMP_PULSE_INITIAL = { opacity: 0, scale: 0.25 };
const BUMP_PULSE_ANIMATE = { opacity: [0.35, 0], scale: 12 };
const BUMP_PULSE_TRANSITION = { duration: 0.55, ease: "easeOut" };

const BUMP_ARROW_INITIAL = { y: 0, scale: 1 };
const BUMP_ARROW_ANIMATE = { y: [0, -3, 0], scale: [1, 1.2, 1] };
const BUMP_ARROW_TRANSITION = { type: "spring", stiffness: 360, damping: 18 };

const BUMP_COUNT_INITIAL = { y: 6, scale: 0.88, opacity: 0.5 };
const BUMP_COUNT_ANIMATE = { y: 0, scale: 1, opacity: 1 };
const BUMP_COUNT_TRANSITION = { type: "spring", stiffness: 420, damping: 22 };

export const BumpButton = ({ hasBumped, bumpCount, onPress, testId, countTestId }) => {
  const [pulseKey, setPulseKey] = useState(0);
  const [countAnimKey, setCountAnimKey] = useState(0);
  const previousCountRef = useRef(bumpCount);

  useEffect(() => {
    if (bumpCount !== previousCountRef.current) {
      setCountAnimKey((value) => value + 1);
      previousCountRef.current = bumpCount;
    }
  }, [bumpCount]);

  const handlePress = () => {
    setPulseKey((value) => value + 1);
    onPress();
  };

  return (
    <button
      type="button"
      onClick={handlePress}
      className={`relative min-h-11 overflow-hidden rounded-full border px-4 py-2 text-sm font-semibold transition-colors ${
        hasBumped
          ? "border-primary/60 bg-primary/20 text-white"
          : "border-black/15 bg-black/5 text-stone-800 hover:bg-black/10"
      }`}
      data-testid={testId}
    >
      <motion.span
        key={`pulse-${pulseKey}`}
        className="pointer-events-none absolute left-1/2 top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border border-primary/50"
        initial={BUMP_PULSE_INITIAL}
        animate={BUMP_PULSE_ANIMATE}
        transition={BUMP_PULSE_TRANSITION}
      />

      <span className="relative z-10 flex items-center gap-2">
        <motion.span
          key={`arrow-${pulseKey}`}
          initial={BUMP_ARROW_INITIAL}
          animate={BUMP_ARROW_ANIMATE}
          transition={BUMP_ARROW_TRANSITION}
        >
          <ArrowBigUp className="h-4 w-4" />
        </motion.span>

        {hasBumped ? "Bumped" : "Bump"}

        <motion.span
          key={`count-${countAnimKey}`}
          initial={BUMP_COUNT_INITIAL}
          animate={BUMP_COUNT_ANIMATE}
          transition={BUMP_COUNT_TRANSITION}
          data-testid={countTestId}
          className="metadata-text"
        >
          {bumpCount}
        </motion.span>
      </span>
    </button>
  );
};
