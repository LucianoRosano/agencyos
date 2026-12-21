/** La página pública del producto está apagada salvo que la instalación la prenda (PRODUCT_PAGE=1). */
export const productPageEnabled = () => process.env.PRODUCT_PAGE === "1";
