import { getImageProps } from "next/image";
import { preload } from "react-dom";

export function HeroBackground() {
  const { props } = getImageProps({
    src: "/images/concert-crowd-hd.jpg",
    alt: "",
    fill: true,
    quality: 65,
    sizes: "100vw",
    className: "object-cover",
    loading: "eager",
    decoding: "sync",
    fetchPriority: "high",
  });

  preload(props.src, {
    as: "image",
    imageSrcSet: props.srcSet,
    imageSizes: props.sizes,
    fetchPriority: "high",
  });

  // eslint-disable-next-line @next/next/no-img-element -- props come from next/image getImageProps
  return <img {...props} alt="" />;
}
