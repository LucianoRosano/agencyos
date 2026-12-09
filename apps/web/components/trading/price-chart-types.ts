export type ChartStyle = "velas" | "heikin" | "linea" | "area" | "barras" | "huecas";
export type IndicatorCfg = {
  id: string;
  key: string;
  params: Record<string, number>;
  colors: Record<string, string>;
  width: number;
  hidden: boolean;
};
