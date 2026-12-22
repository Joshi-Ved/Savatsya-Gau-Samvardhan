import { motion, useReducedMotion } from 'framer-motion';
import { useTheme } from '@/contexts/ThemeContext';

interface AnimatedPageProps {
  children: React.ReactNode;
  className?: string;
}

// Short, non-overshooting fade/slide. ('anticipate' easing overshoots and scale-on-enter made pages jitter.)
const pageVariants = {
  initial: { opacity: 0, y: 8 },
  in: { opacity: 1, y: 0 },
};

const pageTransition = {
  type: 'tween' as const,
  ease: 'easeOut' as const,
  duration: 0.22,
};

const AnimatedPage: React.FC<AnimatedPageProps> = ({ children, className = '' }) => {
  const { config } = useTheme();
  const reduce = useReducedMotion();
  const shouldAnimate = config.animations && !reduce;

  if (!shouldAnimate) {
    return <div className={`w-full ${className}`}>{children}</div>;
  }

  return (
    <motion.div
      initial="initial"
      animate="in"
      variants={pageVariants}
      transition={pageTransition}
      className={`w-full ${className}`}
    >
      {children}
    </motion.div>
  );
};

export default AnimatedPage;
