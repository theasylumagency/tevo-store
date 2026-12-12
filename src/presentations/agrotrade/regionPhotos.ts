// Static imports give each rendition a content-hashed URL and a one-year immutable cache.
import adjara from "../../../public/agrotrade/regions/adjara.webp";
import guria from "../../../public/agrotrade/regions/guria.webp";
import imereti from "../../../public/agrotrade/regions/imereti.webp";
import kakheti from "../../../public/agrotrade/regions/kakheti.webp";
import kvemoKartli from "../../../public/agrotrade/regions/kvemo-kartli.webp";
import racha from "../../../public/agrotrade/regions/racha.webp";
import samtskhe from "../../../public/agrotrade/regions/samtskhe.webp";
import shidaKartli from "../../../public/agrotrade/regions/shida-kartli.webp";
import adjaraSmall from "../../../public/agrotrade/regions/mobile/adjara.webp";
import guriaSmall from "../../../public/agrotrade/regions/mobile/guria.webp";
import imeretiSmall from "../../../public/agrotrade/regions/mobile/imereti.webp";
import kakhetiSmall from "../../../public/agrotrade/regions/mobile/kakheti.webp";
import kvemoKartliSmall from "../../../public/agrotrade/regions/mobile/kvemo-kartli.webp";
import rachaSmall from "../../../public/agrotrade/regions/mobile/racha.webp";
import samtskheSmall from "../../../public/agrotrade/regions/mobile/samtskhe.webp";
import shidaKartliSmall from "../../../public/agrotrade/regions/mobile/shida-kartli.webp";

export const regionPhotos = {
  adjara: { desktop: adjara.src, mobile: adjaraSmall.src },
  guria: { desktop: guria.src, mobile: guriaSmall.src },
  imereti: { desktop: imereti.src, mobile: imeretiSmall.src },
  kakheti: { desktop: kakheti.src, mobile: kakhetiSmall.src },
  "kvemo-kartli": { desktop: kvemoKartli.src, mobile: kvemoKartliSmall.src },
  racha: { desktop: racha.src, mobile: rachaSmall.src },
  samtskhe: { desktop: samtskhe.src, mobile: samtskheSmall.src },
  "shida-kartli": { desktop: shidaKartli.src, mobile: shidaKartliSmall.src },
};
