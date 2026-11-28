// Hand-drawn icons: slightly uneven strokes, round ends, like a felt-tip on a tag.
const S = ({ children, ...p }) => (
  <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" {...p}>{children}</svg>
);

export const IconHome = (p) => (
  <S {...p}>
    <path d="M5.5 15.2 15.8 6.4c.2-.2.5-.2.7 0l10 8.9" />
    <path d="M8.3 13.4v11.9c0 .5.3.8.8.8h14.2c.4 0 .8-.3.8-.8V13.2" />
    <path d="M13.6 26v-6.1c0-.5.4-.9.9-.9h3.2c.5 0 .9.4.9.9V26" />
    <path d="M21.2 9.4V5.8h2.7v6" />
    <path d="M22.5 3.6c.6-.9 1.8-1 2.3-1.9" stroke-width="1.5" />
  </S>
);
export const IconTag = (p) => (
  <S {...p}>
    <path d="M9.6 5.2h12.6l4.4 4.6v16.4c0 .5-.4.9-.9.9H6.2c-.5 0-.9-.4-.9-.9V9.9z" />
    <circle cx="16" cy="10" r="1.7" />
    <path d="M16 8.3C15 5 17.6 3.4 19.4 2.2" stroke-width="1.5" />
    <path d="M10.4 17.2h11.3M10.4 21.4h7.6" stroke-width="1.6" />
  </S>
);
export const IconWorkshop = (p) => (
  <S {...p}>
    <path d="M7.2 4.8h15.5c1 0 1.8.8 1.8 1.8v20.6H9c-1 0-1.8-.8-1.8-1.8z" />
    <path d="M7.2 23.4c0-1 .8-1.9 1.8-1.9h15.5" />
    <path d="M18.6 4.8v8.6l2.1-1.6 2 1.6V4.9" />
    <path d="M11.2 9.6h4.2M11.2 13.6h4.2" stroke-width="1.6" />
  </S>
);
export const IconBack = (p) => (<S {...p}><path d="M19.5 7.2 11 16l8.6 8.8" stroke-width="2.3" /></S>);
export const IconTick = (p) => (<S {...p}><path d="M6.8 16.8c2 1.4 3.6 3.3 5 5.6C15.2 15.6 19.8 10 25.6 6.4" stroke-width="2.6" /></S>);
export const IconStar = ({ filled, ...p }) => (
  <S {...p}><path d="M16 4.6l3.3 7 7.5.9-5.6 5.1 1.5 7.5L16 21.3 9.3 25.1l1.5-7.5-5.6-5.1 7.5-.9z" fill={filled ? 'currentColor' : 'none'} /></S>
);
export const IconLink = (p) => (
  <S {...p}><path d="M13.6 18.4a4.6 4.6 0 0 0 6.6.2l3.7-3.7a4.6 4.6 0 0 0-6.5-6.5L15.9 9.9" /><path d="M18.4 13.6a4.6 4.6 0 0 0-6.6-.2l-3.7 3.7a4.6 4.6 0 0 0 6.5 6.5l1.5-1.5" /></S>
);
export const IconPlus = (p) => (<S {...p}><path d="M16 7.2v17.6M7.2 16.2h17.6" stroke-width="2.2" /></S>);
export const IconShare = (p) => (
  <S {...p}><path d="M16 19.6V4.4M10.8 9.4 16 4.2l5.2 5.2" /><path d="M10.4 13.6H8.6c-.6 0-1 .4-1 1v11.2c0 .6.4 1 1 1h14.8c.6 0 1-.4 1-1V14.6c0-.6-.4-1-1-1h-1.8" /></S>
);
export const IconBell = (p) => (
  <S {...p}><path d="M8.4 22.6c1.4-1.6 1.8-3.4 1.8-6.4 0-4 2.6-6.8 5.8-6.8s5.8 2.8 5.8 6.8c0 3 .4 4.8 1.8 6.4z" /><path d="M13.8 25.6c.5 1 1.3 1.6 2.2 1.6s1.7-.6 2.2-1.6M16 9.4V6.8" /><path d="M14.4 5.2c1-.7 2.2-.7 3.2 0" stroke-width="1.5" /></S>
);
export const IconCamera = (p) => (
  <S {...p}><path d="M5.6 11.4c0-1 .8-1.8 1.8-1.8h3.2l1.9-3h7l1.9 3h3.2c1 0 1.8.8 1.8 1.8v12.4c0 1-.8 1.8-1.8 1.8H7.4c-1 0-1.8-.8-1.8-1.8z" /><circle cx="16" cy="17.4" r="4.6" /></S>
);
export const IconUp = (p) => (<S {...p}><path d="M9 19.6 16 12.4l7 7.2" stroke-width="2.2" /></S>);
export const IconDown = (p) => (<S {...p}><path d="M9 12.6 16 19.8l7-7.2" stroke-width="2.2" /></S>);
export const IconTrash = (p) => (
  <S {...p}><path d="M6.6 9.2h18.8M13 9V6.4h6V9M8.8 9.4l1.2 16.2c0 .6.5 1 1 1h10c.5 0 1-.4 1-1l1.2-16.2" /><path d="M13.6 13.8v8M18.4 13.8v8" stroke-width="1.6" /></S>
);
export const IconClose = (p) => (<S {...p}><path d="M8.6 8.4 23.4 23.6M23.6 8.6 8.4 23.4" stroke-width="2.2" /></S>);
export const IconPencil = (p) => (
  <S {...p}><path d="M6.4 25.6l1.3-5.4L21 6.9c.7-.7 1.8-.7 2.5 0l1.6 1.6c.7.7.7 1.8 0 2.5L11.8 24.3z" /><path d="M18.8 9.2l4 4" /></S>
);
export const IconQuestion = (p) => (
  <S {...p}><path d="M6 8.2c0-1.2 1-2.2 2.2-2.2h15.6c1.2 0 2.2 1 2.2 2.2v11c0 1.2-1 2.2-2.2 2.2H14l-5.4 4.4v-4.4h-.4C7 21.4 6 20.4 6 19.2z" /><path d="M13.4 11.2c.3-1.4 1.4-2.2 2.8-2.2 1.6 0 2.8 1 2.8 2.4 0 2.2-3 2.2-3 4.4" /><circle cx="16" cy="18.4" r=".4" fill="currentColor" /></S>
);
export const IconSeal = (p) => (
  <svg viewBox="0 0 64 64" aria-hidden="true" {...p}>
    <path d="M32 4c6 0 9 3 13 4.5s8 1.5 10 6-1 8 .5 12.5 4.5 8 2.5 12.5-6.5 5-9 9-3 8.5-8 10-8-2-12-1.5S22 61 18 59s-4-6.5-7.5-9.5S3 45 2.5 40.5s3-7.5 3-12-3.5-8-1.5-12.5S12 11 16 8.5 26 4 32 4z" fill="#9e2a2b" />
    <circle cx="32" cy="32" r="18" fill="none" stroke="#771c1f" stroke-width="2.5" opacity=".8" />
    <path d="M32 19.5l3.6 7.4 8.2 1.1-6 5.7 1.5 8.1-7.3-3.9-7.3 3.9 1.5-8.1-6-5.7 8.2-1.1z" fill="#e6c27c" opacity=".95" />
  </svg>
);
export const IconBauble = (p) => (
  <svg viewBox="0 0 48 48" aria-hidden="true" {...p}>
    <path d="M24 0v8" stroke="#d9bd92" stroke-width="2" />
    <rect x="19" y="7" width="10" height="6" rx="1.5" fill="#b88a3a" />
    <circle cx="24" cy="29" r="16" fill="#9e2a2b" />
    <path d="M10 27c6 3 22 3 28 0" stroke="#e6c27c" stroke-width="2" fill="none" />
    <circle cx="18" cy="22" r="3.5" fill="#fff" opacity=".25" />
  </svg>
);
