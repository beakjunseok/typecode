// 연습 '코드 쓰기'에서 통째로 따라 치는 프로그램. 어느 언어든 같은 문제를 풀고 같은 결과를 낸다(SQL만 문제가 따로다).
// scripts/verify-code-pieces.mjs가 실제 컴파일러로 전부 돌려 output과 같은지 확인한다.

// output: 이 코드를 돌리면 나오는 글
export const CODE_PROBLEMS = Object.freeze({
  stars: Object.freeze({ title: '별 찍기', output: "*\n**\n***\n****\n*****" }),
  gugudan: Object.freeze({ title: '구구단 7단', output: "7 x 1 = 7\n7 x 2 = 14\n7 x 3 = 21\n7 x 4 = 28\n7 x 5 = 35\n7 x 6 = 42\n7 x 7 = 49\n7 x 8 = 56\n7 x 9 = 63" }),
  fizzbuzz: Object.freeze({ title: 'FizzBuzz', output: "1\n2\nFizz\n4\nBuzz\nFizz\n7\n8\nFizz\nBuzz\n11\nFizz\n13\n14\nFizzBuzz" }),
  factorial: Object.freeze({ title: '10 팩토리얼', output: "3628800" }),
  fibonacci: Object.freeze({ title: '피보나치 수', output: "0\n1\n1\n2\n3\n5\n8\n13\n21\n34" }),
  primes: Object.freeze({ title: '30보다 작은 소수', output: "2\n3\n5\n7\n11\n13\n17\n19\n23\n29" }),
  bubble: Object.freeze({ title: '버블 정렬', output: "1\n2\n3\n4\n5" }),
  binary: Object.freeze({ title: '이진 탐색', output: "3" }),
  selectall: Object.freeze({ title: '월급 300 이상', output: "mina | 500\nsora | 400\njun | 300" }),
  groupby: Object.freeze({ title: '부서별 평균 월급', output: "design | 300\ndev | 400" }),
  second: Object.freeze({ title: '둘째로 높은 월급', output: "400" }),
  duplicates: Object.freeze({ title: '겹치는 이메일', output: "jun@a.com | 2" }),
  noorder: Object.freeze({ title: '사람 없는 부서', output: "sales" }),
  rank: Object.freeze({ title: '월급 순위', output: "mina | 500 | 1\nsora | 400 | 2\njun | 300 | 3\ntae | 200 | 4" })
});

// 언어마다 { 문제: 코드 }. 들여쓰기는 보이기만 하고 치지 않는다
export const CODE_PIECES = Object.freeze({
  javascript: Object.freeze({
    stars: `for (let row = 1; row <= 5; row++) {
  console.log("*".repeat(row));
}`,
    gugudan: `const dan = 7;
for (let i = 1; i <= 9; i++) {
  console.log(dan + " x " + i + " = " + dan * i);
}`,
    fizzbuzz: `for (let i = 1; i <= 15; i++) {
  if (i % 15 === 0) console.log("FizzBuzz");
  else if (i % 3 === 0) console.log("Fizz");
  else if (i % 5 === 0) console.log("Buzz");
  else console.log(i);
}`,
    factorial: `function factorial(n) {
  if (n <= 1) return 1;
  return n * factorial(n - 1);
}
console.log(factorial(10));`,
    fibonacci: `let a = 0;
let b = 1;
for (let i = 0; i < 10; i++) {
  console.log(a);
  [a, b] = [b, a + b];
}`,
    primes: `function isPrime(n) {
  for (let i = 2; i * i <= n; i++) {
    if (n % i === 0) return false;
  }
  return n > 1;
}
for (let n = 2; n < 30; n++) {
  if (isPrime(n)) console.log(n);
}`,
    bubble: `const list = [5, 1, 4, 2, 3];
for (let i = 0; i < list.length; i++) {
  for (let j = 0; j < list.length - 1 - i; j++) {
    if (list[j] > list[j + 1]) {
      [list[j], list[j + 1]] = [list[j + 1], list[j]];
    }
  }
}
list.forEach(value => console.log(value));`,
    binary: `const list = [1, 3, 5, 7, 9, 11];
const target = 7;
let low = 0;
let high = list.length - 1;
while (low <= high) {
  const mid = Math.floor((low + high) / 2);
  if (list[mid] === target) {
    console.log(mid);
    break;
  }
  if (list[mid] < target) low = mid + 1;
  else high = mid - 1;
}`
  }),
  typescript: Object.freeze({
    stars: `const height: number = 5;
for (let row = 1; row <= height; row++) {
  console.log("*".repeat(row));
}`,
    gugudan: `const dan: number = 7;
for (let i = 1; i <= 9; i++) {
  console.log(dan + " x " + i + " = " + dan * i);
}`,
    fizzbuzz: `function fizzBuzz(n: number): string {
  if (n % 15 === 0) return "FizzBuzz";
  if (n % 3 === 0) return "Fizz";
  if (n % 5 === 0) return "Buzz";
  return String(n);
}
for (let i = 1; i <= 15; i++) {
  console.log(fizzBuzz(i));
}`,
    factorial: `function factorial(n: number): number {
  if (n <= 1) return 1;
  return n * factorial(n - 1);
}
console.log(factorial(10));`,
    fibonacci: `let a: number = 0;
let b: number = 1;
for (let i = 0; i < 10; i++) {
  console.log(a);
  [a, b] = [b, a + b];
}`,
    primes: `function isPrime(n: number): boolean {
  for (let i = 2; i * i <= n; i++) {
    if (n % i === 0) return false;
  }
  return n > 1;
}
for (let n = 2; n < 30; n++) {
  if (isPrime(n)) console.log(n);
}`,
    bubble: `const list: number[] = [5, 1, 4, 2, 3];
for (let i = 0; i < list.length; i++) {
  for (let j = 0; j < list.length - 1 - i; j++) {
    if (list[j] > list[j + 1]) {
      [list[j], list[j + 1]] = [list[j + 1], list[j]];
    }
  }
}
list.forEach(value => console.log(value));`,
    binary: `const list: number[] = [1, 3, 5, 7, 9, 11];
const target = 7;
let low = 0;
let high = list.length - 1;
while (low <= high) {
  const mid = Math.floor((low + high) / 2);
  if (list[mid] === target) {
    console.log(mid);
    break;
  }
  if (list[mid] < target) low = mid + 1;
  else high = mid - 1;
}`
  }),
  python: Object.freeze({
    stars: `for row in range(1, 6):
    print("*" * row)`,
    gugudan: `dan = 7
for i in range(1, 10):
    print(f"{dan} x {i} = {dan * i}")`,
    fizzbuzz: `for i in range(1, 16):
    if i % 15 == 0:
        print("FizzBuzz")
    elif i % 3 == 0:
        print("Fizz")
    elif i % 5 == 0:
        print("Buzz")
    else:
        print(i)`,
    factorial: `def factorial(n):
    if n <= 1:
        return 1
    return n * factorial(n - 1)

print(factorial(10))`,
    fibonacci: `a, b = 0, 1
for _ in range(10):
    print(a)
    a, b = b, a + b`,
    primes: `def is_prime(n):
    for i in range(2, int(n ** 0.5) + 1):
        if n % i == 0:
            return False
    return n > 1

for n in range(2, 30):
    if is_prime(n):
        print(n)`,
    bubble: `numbers = [5, 1, 4, 2, 3]
for i in range(len(numbers)):
    for j in range(len(numbers) - 1 - i):
        if numbers[j] > numbers[j + 1]:
            numbers[j], numbers[j + 1] = numbers[j + 1], numbers[j]

for number in numbers:
    print(number)`,
    binary: `numbers = [1, 3, 5, 7, 9, 11]
target = 7
low, high = 0, len(numbers) - 1
while low <= high:
    mid = (low + high) // 2
    if numbers[mid] == target:
        print(mid)
        break
    if numbers[mid] < target:
        low = mid + 1
    else:
        high = mid - 1`
  }),
  java: Object.freeze({
    stars: `public class Main {
    public static void main(String[] args) {
        for (int row = 1; row <= 5; row++) {
            System.out.println("*".repeat(row));
        }
    }
}`,
    gugudan: `public class Main {
    public static void main(String[] args) {
        int dan = 7;
        for (int i = 1; i <= 9; i++) {
            System.out.println(dan + " x " + i + " = " + dan * i);
        }
    }
}`,
    fizzbuzz: `public class Main {
    public static void main(String[] args) {
        for (int i = 1; i <= 15; i++) {
            if (i % 15 == 0) System.out.println("FizzBuzz");
            else if (i % 3 == 0) System.out.println("Fizz");
            else if (i % 5 == 0) System.out.println("Buzz");
            else System.out.println(i);
        }
    }
}`,
    factorial: `public class Main {
    static int factorial(int n) {
        if (n <= 1) return 1;
        return n * factorial(n - 1);
    }

    public static void main(String[] args) {
        System.out.println(factorial(10));
    }
}`,
    fibonacci: `public class Main {
    public static void main(String[] args) {
        int a = 0, b = 1;
        for (int i = 0; i < 10; i++) {
            System.out.println(a);
            int next = a + b;
            a = b;
            b = next;
        }
    }
}`,
    primes: `public class Main {
    static boolean isPrime(int n) {
        for (int i = 2; i * i <= n; i++) {
            if (n % i == 0) return false;
        }
        return n > 1;
    }

    public static void main(String[] args) {
        for (int n = 2; n < 30; n++) {
            if (isPrime(n)) System.out.println(n);
        }
    }
}`,
    bubble: `public class Main {
    public static void main(String[] args) {
        int[] list = {5, 1, 4, 2, 3};
        for (int i = 0; i < 5; i++) {
            for (int j = 0; j < 4 - i; j++) {
                if (list[j] > list[j + 1]) {
                    int temp = list[j];
                    list[j] = list[j + 1];
                    list[j + 1] = temp;
                }
            }
        }
        for (int i = 0; i < 5; i++) System.out.println(list[i]);
    }
}`,
    binary: `public class Main {
    public static void main(String[] args) {
        int[] list = {1, 3, 5, 7, 9, 11};
        int target = 7, low = 0, high = 5;
        while (low <= high) {
            int mid = (low + high) / 2;
            if (list[mid] == target) {
                System.out.println(mid);
                break;
            }
            if (list[mid] < target) low = mid + 1;
            else high = mid - 1;
        }
    }
}`
  }),
  csharp: Object.freeze({
    stars: `using System;

class Program {
    static void Main() {
        for (int row = 1; row <= 5; row++) {
            Console.WriteLine(new string('*', row));
        }
    }
}`,
    gugudan: `using System;

class Program {
    static void Main() {
        int dan = 7;
        for (int i = 1; i <= 9; i++) {
            Console.WriteLine(dan + " x " + i + " = " + dan * i);
        }
    }
}`,
    fizzbuzz: `using System;

class Program {
    static void Main() {
        for (int i = 1; i <= 15; i++) {
            if (i % 15 == 0) Console.WriteLine("FizzBuzz");
            else if (i % 3 == 0) Console.WriteLine("Fizz");
            else if (i % 5 == 0) Console.WriteLine("Buzz");
            else Console.WriteLine(i);
        }
    }
}`,
    factorial: `using System;

class Program {
    static int factorial(int n) {
        if (n <= 1) return 1;
        return n * factorial(n - 1);
    }

    static void Main() {
        Console.WriteLine(factorial(10));
    }
}`,
    fibonacci: `using System;

class Program {
    static void Main() {
        int a = 0, b = 1;
        for (int i = 0; i < 10; i++) {
            Console.WriteLine(a);
            int next = a + b;
            a = b;
            b = next;
        }
    }
}`,
    primes: `using System;

class Program {
    static bool isPrime(int n) {
        for (int i = 2; i * i <= n; i++) {
            if (n % i == 0) return false;
        }
        return n > 1;
    }

    static void Main() {
        for (int n = 2; n < 30; n++) {
            if (isPrime(n)) Console.WriteLine(n);
        }
    }
}`,
    bubble: `using System;

class Program {
    static void Main() {
        int[] list = { 5, 1, 4, 2, 3 };
        for (int i = 0; i < 5; i++) {
            for (int j = 0; j < 4 - i; j++) {
                if (list[j] > list[j + 1]) {
                    int temp = list[j];
                    list[j] = list[j + 1];
                    list[j + 1] = temp;
                }
            }
        }
        for (int i = 0; i < 5; i++) Console.WriteLine(list[i]);
    }
}`,
    binary: `using System;

class Program {
    static void Main() {
        int[] list = { 1, 3, 5, 7, 9, 11 };
        int target = 7, low = 0, high = 5;
        while (low <= high) {
            int mid = (low + high) / 2;
            if (list[mid] == target) {
                Console.WriteLine(mid);
                break;
            }
            if (list[mid] < target) low = mid + 1;
            else high = mid - 1;
        }
    }
}`
  }),
  c: Object.freeze({
    stars: `#include <stdio.h>

int main(void) {
    for (int row = 1; row <= 5; row++) {
        for (int i = 0; i < row; i++) putchar('*');
        putchar('\\n');
    }
    return 0;
}`,
    gugudan: `#include <stdio.h>

int main(void) {
    int dan = 7;
    for (int i = 1; i <= 9; i++) {
        printf("%d x %d = %d\\n", dan, i, dan * i);
    }
    return 0;
}`,
    fizzbuzz: `#include <stdio.h>

int main(void) {
    for (int i = 1; i <= 15; i++) {
        if (i % 15 == 0) puts("FizzBuzz");
        else if (i % 3 == 0) puts("Fizz");
        else if (i % 5 == 0) puts("Buzz");
        else printf("%d\\n", i);
    }
    return 0;
}`,
    factorial: `#include <stdio.h>

int factorial(int n) {
    if (n <= 1) return 1;
    return n * factorial(n - 1);
}

int main(void) {
    printf("%d\\n", factorial(10));
    return 0;
}`,
    fibonacci: `#include <stdio.h>

int main(void) {
    int a = 0, b = 1;
    for (int i = 0; i < 10; i++) {
        printf("%d\\n", a);
        int next = a + b;
        a = b;
        b = next;
    }
    return 0;
}`,
    primes: `#include <stdio.h>

int isPrime(int n) {
    for (int i = 2; i * i <= n; i++) {
        if (n % i == 0) return 0;
    }
    return n > 1;
}

int main(void) {
    for (int n = 2; n < 30; n++) {
        if (isPrime(n)) printf("%d\\n", n);
    }
    return 0;
}`,
    bubble: `#include <stdio.h>

int main(void) {
    int list[] = {5, 1, 4, 2, 3};
    for (int i = 0; i < 5; i++) {
        for (int j = 0; j < 4 - i; j++) {
            if (list[j] > list[j + 1]) {
                int temp = list[j];
                list[j] = list[j + 1];
                list[j + 1] = temp;
            }
        }
    }
    for (int i = 0; i < 5; i++) printf("%d\\n", list[i]);
    return 0;
}`,
    binary: `#include <stdio.h>

int main(void) {
    int list[] = {1, 3, 5, 7, 9, 11};
    int target = 7, low = 0, high = 5;
    while (low <= high) {
        int mid = (low + high) / 2;
        if (list[mid] == target) {
            printf("%d\\n", mid);
            break;
        }
        if (list[mid] < target) low = mid + 1;
        else high = mid - 1;
    }
    return 0;
}`
  }),
  cpp: Object.freeze({
    stars: `#include <iostream>
using namespace std;

int main() {
    for (int row = 1; row <= 5; row++) {
        cout << string(row, '*') << endl;
    }
}`,
    gugudan: `#include <iostream>
using namespace std;

int main() {
    int dan = 7;
    for (int i = 1; i <= 9; i++) {
        cout << dan << " x " << i << " = " << dan * i << endl;
    }
}`,
    fizzbuzz: `#include <iostream>
using namespace std;

int main() {
    for (int i = 1; i <= 15; i++) {
        if (i % 15 == 0) cout << "FizzBuzz" << endl;
        else if (i % 3 == 0) cout << "Fizz" << endl;
        else if (i % 5 == 0) cout << "Buzz" << endl;
        else cout << i << endl;
    }
}`,
    factorial: `#include <iostream>
using namespace std;

int factorial(int n) {
    if (n <= 1) return 1;
    return n * factorial(n - 1);
}

int main() {
    cout << factorial(10) << endl;
}`,
    fibonacci: `#include <iostream>
using namespace std;

int main() {
    int a = 0, b = 1;
    for (int i = 0; i < 10; i++) {
        cout << a << endl;
        int next = a + b;
        a = b;
        b = next;
    }
}`,
    primes: `#include <iostream>
using namespace std;

bool isPrime(int n) {
    for (int i = 2; i * i <= n; i++) {
        if (n % i == 0) return false;
    }
    return n > 1;
}

int main() {
    for (int n = 2; n < 30; n++) {
        if (isPrime(n)) cout << n << endl;
    }
}`,
    bubble: `#include <iostream>
#include <vector>
using namespace std;

int main() {
    vector<int> list = {5, 1, 4, 2, 3};
    for (int i = 0; i < 5; i++) {
        for (int j = 0; j < 4 - i; j++) {
            if (list[j] > list[j + 1]) {
                swap(list[j], list[j + 1]);
            }
        }
    }
    for (int value : list) cout << value << endl;
}`,
    binary: `#include <iostream>
#include <vector>
using namespace std;

int main() {
    vector<int> list = {1, 3, 5, 7, 9, 11};
    int target = 7, low = 0, high = 5;
    while (low <= high) {
        int mid = (low + high) / 2;
        if (list[mid] == target) {
            cout << mid << endl;
            break;
        }
        if (list[mid] < target) low = mid + 1;
        else high = mid - 1;
    }
}`
  }),
  go: Object.freeze({
    stars: `package main

import (
    "fmt"
    "strings"
)

func main() {
    for row := 1; row <= 5; row++ {
        fmt.Println(strings.Repeat("*", row))
    }
}`,
    gugudan: `package main

import "fmt"

func main() {
    dan := 7
    for i := 1; i <= 9; i++ {
        fmt.Println(dan, "x", i, "=", dan*i)
    }
}`,
    fizzbuzz: `package main

import "fmt"

func main() {
    for i := 1; i <= 15; i++ {
        switch {
        case i%15 == 0:
            fmt.Println("FizzBuzz")
        case i%3 == 0:
            fmt.Println("Fizz")
        case i%5 == 0:
            fmt.Println("Buzz")
        default:
            fmt.Println(i)
        }
    }
}`,
    factorial: `package main

import "fmt"

func factorial(n int) int {
    if n <= 1 {
        return 1
    }
    return n * factorial(n-1)
}

func main() {
    fmt.Println(factorial(10))
}`,
    fibonacci: `package main

import "fmt"

func main() {
    a, b := 0, 1
    for i := 0; i < 10; i++ {
        fmt.Println(a)
        a, b = b, a+b
    }
}`,
    primes: `package main

import "fmt"

func isPrime(n int) bool {
    for i := 2; i*i <= n; i++ {
        if n%i == 0 {
            return false
        }
    }
    return n > 1
}

func main() {
    for n := 2; n < 30; n++ {
        if isPrime(n) {
            fmt.Println(n)
        }
    }
}`,
    bubble: `package main

import "fmt"

func main() {
    list := []int{5, 1, 4, 2, 3}
    for i := range list {
        for j := 0; j < len(list)-1-i; j++ {
            if list[j] > list[j+1] {
                list[j], list[j+1] = list[j+1], list[j]
            }
        }
    }
    for _, value := range list {
        fmt.Println(value)
    }
}`,
    binary: `package main

import "fmt"

func main() {
    list := []int{1, 3, 5, 7, 9, 11}
    target := 7
    low, high := 0, len(list)-1
    for low <= high {
        mid := (low + high) / 2
        if list[mid] == target {
            fmt.Println(mid)
            break
        }
        if list[mid] < target {
            low = mid + 1
        } else {
            high = mid - 1
        }
    }
}`
  }),
  rust: Object.freeze({
    stars: `fn main() {
    for row in 1..=5 {
        println!("{}", "*".repeat(row));
    }
}`,
    gugudan: `fn main() {
    let dan = 7;
    for i in 1..=9 {
        println!("{} x {} = {}", dan, i, dan * i);
    }
}`,
    fizzbuzz: `fn main() {
    for i in 1..=15 {
        match (i % 3, i % 5) {
            (0, 0) => println!("FizzBuzz"),
            (0, _) => println!("Fizz"),
            (_, 0) => println!("Buzz"),
            _ => println!("{}", i),
        }
    }
}`,
    factorial: `fn factorial(n: u32) -> u32 {
    if n <= 1 {
        return 1;
    }
    n * factorial(n - 1)
}

fn main() {
    println!("{}", factorial(10));
}`,
    fibonacci: `fn main() {
    let mut a = 0;
    let mut b = 1;
    for _ in 0..10 {
        println!("{}", a);
        (a, b) = (b, a + b);
    }
}`,
    primes: `fn is_prime(n: u32) -> bool {
    n > 1 && (2..n).all(|i| n % i != 0)
}

fn main() {
    for n in 2..30 {
        if is_prime(n) {
            println!("{}", n);
        }
    }
}`,
    bubble: `fn main() {
    let mut list = [5, 1, 4, 2, 3];
    for i in 0..list.len() {
        for j in 0..list.len() - 1 - i {
            if list[j] > list[j + 1] {
                list.swap(j, j + 1);
            }
        }
    }
    for value in list {
        println!("{}", value);
    }
}`,
    binary: `fn main() {
    let list = [1, 3, 5, 7, 9, 11];
    let target = 7;
    let mut low = 0;
    let mut high = list.len() - 1;
    while low <= high {
        let mid = (low + high) / 2;
        if list[mid] == target {
            println!("{}", mid);
            break;
        }
        if list[mid] < target {
            low = mid + 1;
        } else {
            high = mid - 1;
        }
    }
}`
  }),
  kotlin: Object.freeze({
    stars: `fun main() {
    for (row in 1..5) {
        println("*".repeat(row))
    }
}`,
    gugudan: `fun main() {
    val dan = 7
    for (i in 1..9) {
        println("$dan x $i = \${dan * i}")
    }
}`,
    fizzbuzz: `fun main() {
    for (i in 1..15) {
        when {
            i % 15 == 0 -> println("FizzBuzz")
            i % 3 == 0 -> println("Fizz")
            i % 5 == 0 -> println("Buzz")
            else -> println(i)
        }
    }
}`,
    factorial: `fun factorial(n: Int): Int {
    if (n <= 1) return 1
    return n * factorial(n - 1)
}

fun main() {
    println(factorial(10))
}`,
    fibonacci: `fun main() {
    var a = 0
    var b = 1
    repeat(10) {
        println(a)
        val next = a + b
        a = b
        b = next
    }
}`,
    primes: `fun isPrime(n: Int): Boolean {
    return n > 1 && (2 until n).none { n % it == 0 }
}

fun main() {
    for (n in 2 until 30) {
        if (isPrime(n)) println(n)
    }
}`,
    bubble: `fun main() {
    val list = mutableListOf(5, 1, 4, 2, 3)
    for (i in list.indices) {
        for (j in 0 until list.size - 1 - i) {
            if (list[j] > list[j + 1]) {
                val temp = list[j]
                list[j] = list[j + 1]
                list[j + 1] = temp
            }
        }
    }
    list.forEach { println(it) }
}`,
    binary: `fun main() {
    val list = listOf(1, 3, 5, 7, 9, 11)
    val target = 7
    var low = 0
    var high = list.size - 1
    while (low <= high) {
        val mid = (low + high) / 2
        if (list[mid] == target) {
            println(mid)
            break
        }
        if (list[mid] < target) low = mid + 1
        else high = mid - 1
    }
}`
  }),
  swift: Object.freeze({
    stars: `for row in 1...5 {
    print(String(repeating: "*", count: row))
}`,
    gugudan: `let dan = 7
for i in 1...9 {
    print("\\(dan) x \\(i) = \\(dan * i)")
}`,
    fizzbuzz: `for i in 1...15 {
    switch (i % 3, i % 5) {
    case (0, 0): print("FizzBuzz")
    case (0, _): print("Fizz")
    case (_, 0): print("Buzz")
    default: print(i)
    }
}`,
    factorial: `func factorial(_ n: Int) -> Int {
    if n <= 1 { return 1 }
    return n * factorial(n - 1)
}

print(factorial(10))`,
    fibonacci: `var a = 0
var b = 1
for _ in 0..<10 {
    print(a)
    (a, b) = (b, a + b)
}`,
    primes: `func isPrime(_ n: Int) -> Bool {
    var i = 2
    while i * i <= n {
        if n % i == 0 { return false }
        i += 1
    }
    return n > 1
}

for n in 2..<30 {
    if isPrime(n) { print(n) }
}`,
    bubble: `var list = [5, 1, 4, 2, 3]
for i in 0..<list.count {
    for j in 0..<(list.count - 1 - i) {
        if list[j] > list[j + 1] {
            list.swapAt(j, j + 1)
        }
    }
}
for value in list {
    print(value)
}`,
    binary: `let list = [1, 3, 5, 7, 9, 11]
let target = 7
var low = 0
var high = list.count - 1
while low <= high {
    let mid = (low + high) / 2
    if list[mid] == target {
        print(mid)
        break
    }
    if list[mid] < target {
        low = mid + 1
    } else {
        high = mid - 1
    }
}`
  }),
  sql: Object.freeze({
    selectall: `SELECT name, salary
FROM employees
WHERE salary >= 300
ORDER BY salary DESC;`,
    groupby: `SELECT d.name, AVG(e.salary)
FROM employees e
JOIN departments d ON d.id = e.department_id
GROUP BY d.name
ORDER BY d.name;`,
    second: `SELECT MAX(salary)
FROM employees
WHERE salary < (
    SELECT MAX(salary)
    FROM employees
);`,
    duplicates: `SELECT email, COUNT(*)
FROM employees
GROUP BY email
HAVING COUNT(*) > 1;`,
    noorder: `SELECT d.name
FROM departments d
LEFT JOIN employees e ON e.department_id = d.id
WHERE e.id IS NULL;`,
    rank: `SELECT name, salary,
    RANK() OVER (ORDER BY salary DESC) AS place
FROM employees
ORDER BY place, name;`
  })
});
