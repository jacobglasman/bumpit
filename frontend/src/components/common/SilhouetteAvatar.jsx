export const SilhouetteAvatar = ({ testId }) => {
  return (
    <div
      className="relative flex h-full w-full items-center justify-center rounded-full bg-stone-300"
      data-testid={testId}
    >
      <span className="absolute top-[24%] h-[30%] w-[30%] rounded-full bg-stone-500/85" />
      <span className="absolute bottom-[16%] h-[32%] w-[58%] rounded-t-full bg-stone-500/85" />
    </div>
  );
};
