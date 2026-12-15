#include <stdio.h>
#include <string.h>

int main(void) {
    char text[201], word[51];
    fgets(text, sizeof text, stdin);
    fgets(word, sizeof word, stdin);
    text[strcspn(text, "\n")] = '\0';   /* drop the new line fgets keeps */
    word[strcspn(word, "\n")] = '\0';

    char *p = strstr(text, word);
    if (p) printf("Found at index %d\n", (int)(p - text));
    else printf("Not found\n");

    int count = 0;
    while (p) {
        count++;
        p = strstr(p + 1, word);   /* look again from the next character */
    }
    printf("Occurrences: %d\n", count);
    return 0;
}
