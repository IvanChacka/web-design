export function computeGlobalKpis(routes: any[], ports: any[], airports: any[]) {
  return [
    { label: 'Routes', value: routes.length, color: '#00f0ff' },
    { label: 'Ports', value: ports.length, color: '#64ffda' },
    { label: 'Airports', value: airports.length, color: '#ff9f43' },
    { label: 'High Risk', value: routes.filter((route) => route.riskLevel === 'high').length, color: '#ff4757' },
  ]
}

export function computeMetricCards(routes: any[], ports: any[], airports: any[]) {
  const shippingVol = routes
    .filter((route) => route.routeType === 'shipping')
    .reduce((sum, route) => sum + route.volume, 0)
  const airVol = routes
    .filter((route) => route.routeType === 'air')
    .reduce((sum, route) => sum + route.volume, 0)
  const avgDelay = routes.length
    ? routes.reduce((sum, route) => sum + route.delayIndex, 0) / routes.length
    : 0

  return [
    { label: 'Active Ports', value: ports.length, unit: '', color: '#00f0ff', icon: 'P' },
    { label: 'Aviation Hubs', value: airports.length, unit: '', color: '#ff9f43', icon: 'A' },
    { label: 'Total Route Volume', value: (shippingVol + airVol).toLocaleString(), unit: 'K', color: '#64ffda', icon: 'R' },
    { label: 'Avg Delay Index', value: avgDelay.toFixed(1), unit: '', color: '#f9f06b', icon: 'D' },
  ]
}
