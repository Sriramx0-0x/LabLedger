#include <stdio.h>

int main(void) {
    int x, count = 0;
    long sum = 0;
    do {
        if (scanf("%d", &x) != 1) break;
        if (x != 0) {
            sum += x;
            count++;
        }
    } while (x != 0);
    printf("Sum = %ld\n", sum);
    printf("Count = %d\n", count);
    return 0;
}
