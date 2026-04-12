import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { ArrowBigUp } from "lucide-react";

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
    if (hasBumped) return;
    setPulseKey((value) => value + 1);
    onPress();
  };

  return (
    <button
      type="button"
      onClick={handlePress}
      disabled={hasBumped}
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
        initial={{ opacity: 0, scale: 0.25 }}
        animate={{ opacity: [0.35, 0], scale: 12 }}
        transition={{ duration: 0.55, ease: "easeOut" }}
      />

      <span className="relative z-10 flex items-center gap-2">
        <motion.span
          key={`arrow-${pulseKey}`}
          initial={{ y: 0, scale: 1 }}
          animate={{ y: [0, -3, 0], scale: [1, 1.2, 1] }}
          transition={{ type: "spring", stiffness: 360, damping: 18 }}
        >
          <ArrowBigUp className="h-4 w-4" />
        </motion.span>

        {hasBumped ? "Bumped" : "Bump"}

        <motion.span
          key={`count-${countAnimKey}`}
          initial={{ y: 6, scale: 0.88, opacity: 0.5 }}
          animate={{ y: 0, scale: 1, opacity: 1 }}
          transition={{ type: "spring", stiffness: 420, damping: 22 }}
          data-testid={countTestId}
          className="metadata-text"
        >
          {bumpCount}
        </motion.span>
      </span>
    </button>
  );
};
