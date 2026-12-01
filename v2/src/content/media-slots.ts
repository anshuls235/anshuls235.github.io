/**
 * Optional cinematic clips. Drop the file at the listed public path and
 * flip the matching flag. Until then, each section keeps its procedural art.
 *
 * heroLoop        public/media/hero-loop.mp4
 * cityBengaluru   public/media/city-bengaluru.mp4
 * cityDelhi       public/media/city-delhi.mp4
 * cityDubai       public/media/city-dubai.mp4
 * contactLoop     public/media/contact-loop.mp4
 */
export const mediaSlots = {
  heroLoop: false,
  cityBengaluru: false,
  cityDelhi: false,
  cityDubai: false,
  contactLoop: false,
} as const;

export const mediaFiles = {
  heroLoop: "/media/hero-loop.mp4",
  cityBengaluru: "/media/city-bengaluru.mp4",
  cityDelhi: "/media/city-delhi.mp4",
  cityDubai: "/media/city-dubai.mp4",
  contactLoop: "/media/contact-loop.mp4",
} as const;

export type MediaSlot = keyof typeof mediaSlots;
