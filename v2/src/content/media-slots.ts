/**
 * The night film is wired directly:
 *   hero-loop.mp4 / .webm and hero-poster.jpg
 *   hero-loop-mobile.mp4 / .webm and hero-poster-mobile.jpg
 *   section-lattice, section-desert, section-coast (.webp + .jpg)
 *   og.jpg
 *
 * contactLoop stays optional. Drop public/media/contact-loop.mp4 and
 * flip the flag; until then the contact plate keeps its gold lamp.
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
