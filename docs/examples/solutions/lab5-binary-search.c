#include <stdio.h>

int main(void) {
    int n, a[101], key;
    scanf("%d", &n);
    for (int i = 1; i <= n; i++) scanf("%d", &a[i]);   /* positions 1..n */
    scanf("%d", &key);
    int low = 1, high = n, found = 0;
    printf("Checked:");
    while (low <= high) {
        int mid = (low + high) / 2;
        printf(" %d", mid);
        if (a[mid] == key) {
            found = mid;
            break;
        } else if (key < a[mid]) {
            high = mid - 1;
        } else {
            low = mid + 1;
        }
    }
    printf("\n");
    if (found) printf("Found at position %d\n", found);
    else printf("Not found\n");
    return 0;
}
