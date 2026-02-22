/**
 * services/llm/responseFormatter.js
 * Formats the AI response based on extracted preferences and recommendation count.
 */

export function formatAIMessage(prefs, resultCount) {
    const parts = [];
    if (prefs.genres?.length > 0)
        parts.push(`genres like **${prefs.genres.join(', ')}**`);
    if (prefs.budget > 0)
        parts.push(`a budget of **$${prefs.budget}**`);
    if (prefs.preferredDates?.length > 0)
        parts.push(`preferred dates around **${prefs.preferredDates.join(', ')}**`);
    if (prefs.locationPreference && prefs.locationPreference !== 'any')
        parts.push(`**${prefs.locationPreference}** location`);
    if (prefs.crowdType && prefs.crowdType !== 'any')
        parts.push(`**${prefs.crowdType}** crowd`);

    const prefSummary = parts.length > 0
        ? `Based on your interest in ${parts.join(', ')}, `
        : 'Based on your message, ';

    if (resultCount === 0) {
        return `${prefSummary}I couldn't find any matching events right now. Try broadening your search.`;
    }

    return `${prefSummary}here are the top ${resultCount} events I found that match your vibe! 🎶`;
}
