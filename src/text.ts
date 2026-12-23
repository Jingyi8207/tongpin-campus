export function naturalRequestText(value: string) {
  return value.replace(/用户(?:希望|想要|想|需要)/g, '').replace(/用户/g, '').replace(/^\s*[，,：:；;]\s*/, '').trim()
}
