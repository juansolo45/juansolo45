/* The charts plot_log5.html draws, by category directory; index.html lists them. Read by both pages.
     data   the chart's <dir>/<data>.js
     axis   "lin" for a linear stem axis (the default is log_5; the URL's axis= overrides)
     vh     (u-charts of a localized synthetic E_2, the w = 0 slice) the unit ṽ_h: its stem and TeX name. On page E_r
            plot_log5.html then draws a class x of filtration f as ṽ_h^j x, j = -(r-1) floor(f/r), so every d_r is drawn
            one stem left and r up, at its true target. The generator named \lambda<tex> (λṽ_h) is written λ^k ṽ_h^k,
            with the ṽ_h powers collected.
     hidden the polynomial generators the chart leaves out (its E_2 is the chart tensor F_p[hidden]), each by its TeX
            name and the stem of its w = 0 (and W = 0) representative g ṽ_h^{-1}; the Generators panel lists their
            multiples. */
globalThis.LOG5_CHARTS = {
  syn_y2_loc: [
    { data: "Y2locWm1__Y2locW0__Y2locW1", label: "Y2loc weight chart (W = 1 | 0 | −1)",
      hidden: [{ tex: "\\tilde{v}_3", stem: 200 }, { tex: "\\tilde{v}_4", stem: 1200 }] },
    { data: "Y2loc", label: "Y2loc u-chart", vh: { stem: 48, tex: "\\tilde{v}_2" },
      hidden: [{ tex: "\\tilde{v}_3", stem: 200 }, { tex: "\\tilde{v}_4", stem: 1200 }] }],
  /* the v_2-localized synthetic ANSS of V(1) (sanss_data/sigma_h2_S160, u <= 3160) with the zeta_2 family entered: d_9(zeta_2),
     d_17(lambda^16 zeta_2), d_25(lambda^32 zeta_2) -- the synthetic shadow of the MRS-type differentials d_10(h_{i,1}) = v_2 b_{i-1,0}^5
     of V(1) (sanss/README.md section 3d). Linear stems, Adams shape. */
  syn_v1_loc_mrs: [
    { data: "Sig2loc", label: "V(1) localized u-chart, ζ₂ family (MRS analog), linear stems", axis: "lin",
      vh: { stem: 48, tex: "\\tilde{v}_2" }, hidden: [] }],
  /* sanss_data/sigma_h2_y2_D8400: u <= 67200, through the d_25 of the h_{4,1} family (sanss/README.md) */
  syn_y2_loc_u67200: [
    { data: "Y2loc", label: "Y2loc u-chart, u ≤ 67200", vh: { stem: 48, tex: "\\tilde{v}_2" },
      hidden: [{ tex: "\\tilde{v}_3", stem: 200 }, { tex: "\\tilde{v}_4", stem: 1200 }] }],
};
