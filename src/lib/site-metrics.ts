export const consentCookie = 'site_metrics_v1';
export const choices: Record<string, readonly string[]> = {
  featured_project_open: ['site-assistant','from-workflows-to-agents','compare'],
  evaluation_open: ['home','projects','assistant','search','about','other'],
  cv_download: ['en','el'],
  project_code_open: ['site-assistant','thesis','jpeg','bashic-shell','image-segmentation','optimization-algorithms','pi-messenger'],
  search_no_results: ['all','projects','formula','publications','pages','files'],
  formula_guide_open: ['grid','racecraft','points','penalties','champions'],
  comparison_interaction: ['season','person','swap','view','axis','cursor','copy'],
  chat_first_message: ['page','bubble'],
};
export function validMetric(event: string, detail: string) {
  return Object.hasOwn(choices, event) && choices[event].includes(detail);
}
