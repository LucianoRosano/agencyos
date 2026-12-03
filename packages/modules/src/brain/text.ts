/** Texto para el Cerebro: palabras vacías del español y normalización sin acentos. Sin dependencias. */

export const STOP = new Set(
  "a al algo algun alguna algunas alguno algunos ante antes aqui asi aun bajo bien cada como con contra cual cuales cuando de del desde donde dos el ella ellas ellos en entre era es esa esas ese eso esos esta estaba estado estan estar este esto estos fue fueron ha hay hace hacer hasta la las le les lo los mas me mi mis mucho muy nada ni no nos nosotros o otra otro para pero poco por porque que quien se ser si sin sobre son su sus tambien te tenemos tener tengo ti tiene todo todos tu tus un una uno unos y ya yo qué cómo cuál cuándo dónde quién le dije dijimos sobre habia había".split(
    " ",
  ),
);

export const normText = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
